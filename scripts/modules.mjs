import { machineModules as generateMachineModules, problemModule, requireDistinctThumbnails, tagProblem, unlistedPackages } from './machine-modules.mjs'
import { readFileSync } from 'node:fs'
import { readFile, readdir, mkdir, writeFile, copyFile, rm, rmdir } from 'node:fs/promises'
import { resolve, dirname, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { pythonCommand } from './python.mjs'
import { parseModuleDocument, requireModuleUiForPublication } from '../src/catalog/module-contract.ts'
import { compareModuleVersions } from '../src/catalog/versions.ts'
import { isDocumentationPath, manifestBuildFields } from './module-source.mjs'
import { resolveModuleFile as file } from '../src/catalog/module-folder.ts'
import { BASELINE_PATH, WAIVERS_PATH, parseQualificationBaseline, parseReleaseWaivers, qualificationReports, requireFolderQualification, evidenceOnBaseProblem, testingVersionProblem, procedureRecordProblem } from './module-qualification.mjs'
import { parseRetainedResourceImpacts, requireModuleResourceImpact } from '../src/catalog/resource-impact.ts'
import { USB_WAIVERS_PATH, parseUsbPackageWaivers } from './retained-evidence.mjs'
import { requireKnownConflicts } from './conflict-ids.mjs'
import { CPU_PRICE_PENDING_PATH, FRAME_COSTS_PATH, cpuPriceProblems, atRestStatus, frameCostStatus, generateFrameCosts, parseCpuPricePending, readCpuPricePending } from './module-cpu-price.mjs'
import { baseSnapshot } from './base-snapshot.mjs'
import { changedModules } from './changed-modules.mjs'
import { aggregate } from './aggregate-rows.mjs'
import { policy } from './check-policy.mjs'
import { owedOrProblem } from './owed.mjs'
import { count } from './work-units.mjs'
// node scripts/modules.mjs [--write] [--base <commit> [--sync-media]] [--also <id>]...
//
// Judges every module folder (scripts/check-policy.json "scope": "library") or, under "changed", the modules this change
// reaches: the changed ones (scripts/changed-modules.mjs), those named with --also and every module whose conflicts name one.
// In both, every folder is parsed and walked for binaries, the frozen files are compared, and the rules across modules (known
// conflicts, CPU prices, catalog pins, thumbnails, packages, and machine-modules.mjs's) run on every manifest; a module outside
// the set is not judged by itself and keeps its row of the base in the generated catalog. Under "library" the narrower run is
// worked out beside the full one (the shadow): a problem of a module outside the set says so, and "scope shadow: differs" is
// printed when the two would not agree. --also widens the set, never narrows it. --sync-media, after a check with --base,
// brings public/module-media to what --write makes. MODWERK_GENERATE_ONLY=1 with --write writes without judging, for a CI job
// whose contract job judges the same commit; a folder that does not parse still fails.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),modules=resolve(root,'sdk/octatrack/modules')
const args=process.argv.slice(2),write=args.includes('--write'),baseIndex=args.indexOf('--base'),base=baseIndex<0?null:args[baseIndex+1]
if(baseIndex>=0&&!base)throw new Error('--base requires a Git commit/ref')
const also=args.flatMap((arg,index)=>arg==='--also'?[args[index+1]]:[])
if(also.some(id=>!id||id.startsWith('--')))throw new Error('--also requires a module id: node scripts/modules.mjs --base <commit> --also <id>')
const syncMedia=args.includes('--sync-media')
if(syncMedia&&(!base||write))throw new Error('--sync-media updates public/module-media after a check against a base: node scripts/modules.mjs --base <commit> --sync-media')
const generateOnly=write&&process.env.MODWERK_GENERATE_ONLY==='1'
// The base, read in a fixed number of Git processes however many modules there are (scripts/base-snapshot.mjs).
const snapshot=base?baseSnapshot(root,base):null,baseCommit=snapshot?.commit??null
const DOCUMENTS='src/catalog/module-documents.json',impactsPath='sdk/module-resource-estimates.json'
if(snapshot)snapshot.load(['sdk/catalog.json',WAIVERS_PATH,USB_WAIVERS_PATH,BASELINE_PATH,impactsPath,CPU_PRICE_PENDING_PATH,DOCUMENTS,FRAME_COSTS_PATH,...snapshot.paths(path=>/^sdk\/[^/]+\/modules\/(?:_submissions\/)?[^/]+\/(?:octamod|modwerk)\.module\.json$/.test(path))])
const previouslyIncluded=baseCommit?new Set(snapshot.has('sdk/catalog.json')?JSON.parse(snapshot.text('sdk/catalog.json')).modules.map(item=>item.id):[]):null
const json=async path=>JSON.parse(await readFile(path,'utf8'))
const frozen=(path,bytes)=>snapshot!==null&&snapshot.has(path)&&snapshot.text(path)!==bytes
const baselineBytes=await readFile(resolve(root,BASELINE_PATH),'utf8'),baseline=parseQualificationBaseline(JSON.parse(baselineBytes))
const waiverBytes=await readFile(resolve(root,WAIVERS_PATH),'utf8'),waivers=parseReleaseWaivers(JSON.parse(waiverBytes))
if(frozen(WAIVERS_PATH,waiverBytes))throw new Error('Owner utility release waivers are frozen to the two approved versions; updates require full qualification.')
const usbWaiverBytes=await readFile(resolve(root,USB_WAIVERS_PATH),'utf8').catch(error=>{if(error.code==='ENOENT')return null;throw error});if(usbWaiverBytes!==null)parseUsbPackageWaivers(JSON.parse(usbWaiverBytes))
if(frozen(USB_WAIVERS_PATH,usbWaiverBytes))throw new Error('Owner USB package waivers are frozen to their exact versions and hashes; a change needs the owner\'s review of this check.')
if(frozen(BASELINE_PATH,baselineBytes))throw new Error('The existing-module qualification baseline is frozen; new modules and updates must supply qualification evidence, never expand or rewrite exemptions.')
const impactBytes=await readFile(resolve(root,impactsPath),'utf8'),impacts=parseRetainedResourceImpacts(JSON.parse(impactBytes),[...baseline.values()])
if(frozen(impactsPath,impactBytes))throw new Error('Initial resource estimates are pinned to the frozen existing versions; updates require a greater module version and resources.impact in the module manifest.')
// The set this change reaches, computed on every run with a base whatever the policy says; null means every module.
let changes=null
if(baseCommit&&!generateOnly)try{changes=changedModules({root,base:baseCommit,warn:()=>{}})}catch{changes=null}
const seeds=changes&&!changes.all?new Set(changes.modules.map(module=>module.folder)):null,scoped=policy(root).scope==='changed'&&seeds!==null
const alsoIds=new Set(also.map(id=>id.replace(/^octatrack[/:]/,''))),seedIds=new Set([...(changes?.all===false?changes.modules.filter(module=>module.machine==='octatrack').map(module=>module.id):[]),...alsoIds])
// Under "changed" a module outside the set keeps its generated row of the base; without one to read, every module is judged.
const baseRows=scoped?(()=>{try{return new Map(JSON.parse(snapshot.text(DOCUMENTS)).modules.map(row=>[row.id,row]))}catch{return null}})():null,narrowed=scoped&&baseRows!==null
const SUFFIX='not from your change: main is broken or the branch is behind'
let shadow=[]
const shadowLine=()=>{if(!shadow.length)return;console.warn('scope shadow: differs ('+shadow.join('; ')+')');count('scopeShadow');shadow=[]}
// A problem of a module outside the set says so; the narrower run would not have judged it.
const blame=error=>{const module=problemModule(error);if(module?.outside&&!String(error.message).endsWith(SUFFIX)){const message=error.message+' ('+SUFFIX+')';if(typeof error.stack==='string')error.stack=error.stack.replace(error.message,()=>message);error.message=message;shadow.push(module.folder+' is outside the change');shadowLine()}return error}
const warnOwed=message=>console.warn((process.env.GITHUB_ACTIONS?'::warning title=Release evidence still to come::':'Release evidence still to come (draft): ')+message)
async function walk(folder){const paths=[];for(const entry of await readdir(folder,{withFileTypes:true})){if(entry.name==='__pycache__')continue;if(entry.isSymbolicLink())throw new Error('Module symlinks are not allowed: '+entry.name);if(entry.isDirectory())paths.push(...(await walk(resolve(folder,entry.name))).map(p=>entry.name+'/'+p));else paths.push(entry.name)}return paths.sort()}
// documents: what the rules across modules see, each folder's manifest as it is here; rows: what the generated catalog lists,
// the same except a module outside the set under "changed", which keeps its row of the base.
const documents=new Map(),rows=new Map(),reached=new Set()
let judgedFolders=0
// Every folder here is held to publication rules, listed or not; point unlisted, unqualified work at the drafts folder.
const listed=new Set((await json(resolve(root,'sdk/catalog.json'))).modules?.map(item=>item.id)??[])
const draftHint=(id,error)=>listed.has(id)?error:new Error(error.message+'. '+id+' is not listed in sdk/catalog.json: keep an unqualified module in sdk/drafts/'+id+'/ (with its notes in CHANGELOG.json there) until it has this evidence; see docs/ADD_A_MODULE.md.',{cause:error})
for(const entry of await readdir(modules,{withFileTypes:true})){
 if(entry.name.startsWith('_')||!entry.isDirectory())continue
 const folder=resolve(modules,entry.name),place='sdk/octatrack/modules/'+entry.name;let document,row=null,needsPublicationUi=false,outside=seeds!==null&&!seeds.has(place)
 try{
 try{document=parseModuleDocument(await json(resolve(folder,'octamod.module.json')))}catch(error){throw new Error(entry.name+': '+error.message,{cause:error})}
 if(document.id!==entry.name)throw new Error('Module ID must match its folder: '+entry.name)
 if(seeds===null||seeds.has(place)||alsoIds.has(document.id)||document.compatibility.conflicts.some(id=>seedIds.has(id)))reached.add(document.id)
 outside=seeds!==null&&!reached.has(document.id)
 const judged=!generateOnly&&(!narrowed||reached.has(document.id))
 if(judged)judgedFolders++
 try{
 if(judged)for(const path of [document.nativeManifest,'README.md',document.tests.report,document.license.file,document.resources.storage.source,document.resources.processing.source,...(document.resources.cpuPrice?[document.resources.cpuPrice.source]:[]),...(document.resources.cpuMeter?[document.resources.cpuMeter.source]:[]),...qualificationReports(document)])await file(folder,path)
 if(!generateOnly)for(const path of await walk(folder))if(/\.(bin|syx|exe|dll|so|dylib|zip)$/i.test(path))throw new Error('Prohibited firmware/binary file: '+document.id+'/'+path)
 if(judged)for(const item of document.media){const target=await file(folder,item.path),bytes=await readFile(target),max=(item.captureType==='audio'?12:5)*1024*1024;if(bytes.length<12||bytes.length>max)throw new Error(item.path+': invalid media size');const image=(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes[0]===255&&bytes[1]===216&&bytes[2]===255||bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP');const audio=(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WAVE'||bytes.toString('ascii',0,4)==='OggS'||bytes.toString('ascii',0,3)==='ID3'||bytes[0]===255&&(bytes[1]&224)===224);if(item.captureType==='audio'?!audio:!image)throw new Error(item.path+': media signature/type differs')}
 if(judged&&baseCommit){const prefix=place+'/',manifestPath=prefix+'octamod.module.json';
  // Where the base holds this module: here, or under sdk/octabam/modules/ before the folders moved (12 November 2026).
  const before=[prefix,'sdk/octabam/modules/'+entry.name+'/'].find(at=>snapshot.has(at+'octamod.module.json')),oldPath=before?before+'octamod.module.json':manifestPath,existed=!!before;const old=existed?parseModuleDocument(JSON.parse(snapshot.text(oldPath))):null;
  // A folder that only moved did not change: its files are compared by content, each named by its path here.
  const moved=existed&&before!==prefix?(()=>{const was=new Map(snapshot.files(before).map(([path,sha])=>[prefix+path.slice(before.length),sha])),now=new Map([...snapshot.index()].filter(([path])=>path.startsWith(prefix)));return[...new Set([...was.keys(),...now.keys()])].filter(path=>was.get(path)!==now.get(path)).concat(snapshot.unstaged().filter(path=>path.startsWith(prefix)).map(snapshot.printed))})():null;
  const changedPaths=moved?[...moved,...snapshot.changed().filter(item=>item.untracked&&item.path.startsWith(prefix)).map(item=>snapshot.printed(item.path))]:snapshot.changedUnder(prefix),changed=changedPaths.length>0;const codeChanged=changedPaths.some(path=>path===manifestPath?!old||manifestBuildFields(snapshot.text(oldPath))!==manifestBuildFields(readFileSync(resolve(folder,'octamod.module.json'),'utf8')):!isDocumentationPath('modules/'+entry.name+'/'+path.slice(prefix.length)));if(old&&codeChanged&&compareModuleVersions(document.version,old.version)<=0)throw new Error(document.id+': every code change (source, native manifest, build fields) requires a greater module version than '+old.version+'; documentation and media edits do not');needsPublicationUi=(!old||changed)&&!document.tests.retainedEvidence}
 if(judged||generateOnly){
 let qualification
 try {
  try {qualification=await requireFolderQualification(folder,document,baseline,waivers,{root,...(baseCommit?{approvedRef:baseCommit}:{})})}
  catch(error){if(needsPublicationUi)requireModuleUiForPublication(document);throw error}
  if(needsPublicationUi&&qualification!=='owner-approved-update')requireModuleUiForPublication(document)
 } catch(error){
  // A draft pull request is work before its unit test (docs/DEVELOPER_WORKFLOW.md): its missing qualification, captures or approval are
  // reported, not failed, so generation and every later check still run (scripts/owed.mjs). Marking it ready runs the full check without this.
  if(!owedOrProblem('qualification',error.message).owed)throw draftHint(document.id,error)
  warnOwed(document.id+': '+error.message)
  qualification='pending'
 }
 const impact=requireModuleResourceImpact(document,['retained','retained-evidence'].includes(qualification)?impacts:undefined,qualification==='retained-evidence'?document.tests.retainedEvidence.moduleVersion:undefined)
 if(qualification==='retained-evidence')console.log(document.id+': retained evidence from '+document.tests.retainedEvidence.moduleVersion+'; runtime and resource inputs unchanged; no new native/hardware qualification required')
 if(judged)for(const key of ['cpu','dsp','memory'])if(!(await readFile(await file(folder,impact[key].source),'utf8')).trim())throw new Error(document.id+': resource estimate source must be a nonempty local text record')
 document={...document,resources:{...document.resources,impact}}
 }else row=baseRows?.get(document.id)??null
 }catch(error){
  // Generating only: the contract job of the same run judges; the row is written as far as it was worked out.
  if(!generateOnly)throw error
 }
 }catch(error){throw blame(tagProblem(error,{folder:place,outside}))}
 documents.set(document.id,document);rows.set(document.id,row??document)
}
if(!generateOnly)for(const document of documents.values())requireKnownConflicts('octatrack',document,new Set(documents.keys()))
// The two DSP source gates from octabam (no rep, no label that prefixes another), over every module, platform and base source: scripts/dsp-source-gates.py.
if(!generateOnly){
const python=pythonCommand()
try{execFileSync(python,['-B','scripts/dsp-source-gates.py',...(baseCommit?['--base',baseCommit]:[])],{cwd:root,encoding:'utf8',stdio:['ignore','ignore','pipe']})}
catch(error){throw new Error('DSP source gates: '+(error.stderr||error.message).trim().split('\n').filter(line=>line.startsWith('error: ')).join('\n'),{cause:error})}
}
const catalog=await json(resolve(root,'sdk/catalog.json'))
if(catalog.schemaVersion!==1||!Array.isArray(catalog.modules)||!/^[a-f0-9]{40}$/.test(catalog.sourceRevision))throw new Error('Invalid SDK catalog pin')
// Every module names its CPU price, a machine's the same as its descriptor's reserved[0]; the ones listed before the rule wait on one list that only shrinks (scripts/module-cpu-price.mjs).
if(!generateOnly){
const basePending=baseCommit&&snapshot.has(CPU_PRICE_PENDING_PATH)?parseCpuPricePending(snapshot.text(CPU_PRICE_PENDING_PATH)):null
const priceProblems=cpuPriceProblems({root,documents,catalog,pending:readCpuPricePending(root),basePending})
if(priceProblems.length){const price=owedOrProblem('cpu-price','CPU price ('+priceProblems.length+'): '+priceProblems.join('\n'));if(!price.owed)throw new Error(price.message);warnOwed(price.message)}
}
const selected=[],seen=new Set()
for(const item of catalog.modules){const document=documents.get(item.id);if(generateOnly){if(document&&!seen.has(item.id)){seen.add(item.id);selected.push(rows.get(item.id))}continue}if(!document||item.version!==document.version||seen.has(item.id))throw new Error('Catalog must pin each included module exactly once at its declared version: '+item.id);if(typeof item.addedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(item.addedAt)||!Number.isFinite(Date.parse(item.addedAt)))throw new Error('Catalog entry needs addedAt, the UTC time the module was first added (for example 2026-10-05T12:00:00Z): '+item.id);if(previouslyIncluded&&!previouslyIncluded.has(item.id))requireModuleUiForPublication(document);seen.add(item.id);selected.push(rows.get(item.id))}
// A release of an effect or a machine carries its instance curve for admission (scripts/module-cpu-price.mjs frameCostStatus).
// What it costs installed and used nowhere, in the frame interrupt and on the CPU meter (atRestStatus): the doctor's line, held here too.
if(!generateOnly){
const failing=[...documents.values()].filter(document=>!narrowed||reached.has(document.id)).flatMap(document=>[['frame cost',frameCostStatus({root,document})],['cost at rest',atRestStatus({root,document})]].map(([what,status])=>[document.id,what,status])).filter(([,,status])=>status.state==='fail')
const curveProblems=failing.map(([id,what,status])=>id+': '+what+': '+status.detail+'. Fix: '+status.fix)
if(curveProblems.length&&!owedOrProblem('module-cost',curveProblems.join('\n')).owed)throw blame(tagProblem(new Error('Module cost ('+curveProblems.length+'): '+curveProblems.join('\n')),{folder:failing.map(([id])=>'sdk/octatrack/modules/'+id).join(', '),outside:seeds!==null&&failing.every(([id])=>!reached.has(id))}))
for(const problem of curveProblems)warnOwed(problem)
}
// Rows of a generated file that belong to modules outside the set and differ from the base. Under "changed" the stale check
// below holds them to the base: their committed rows are the base's (scripts/changed-modules.mjs adds a module whose row a
// change edits), and the generated file takes the base's rows for them. Under "library" they are the shadow's difference.
const foreignRows=(path,text)=>{const table=aggregate(path),before=snapshot.text(path);if(before===null)return[];let a,b;try{a=table.split(before).rows;b=table.split(text).rows}catch{return[]}return[...new Set([...a.keys(),...b.keys()])].filter(owner=>!reached.has(owner)&&JSON.stringify(a.get(owner)??null)!==JSON.stringify(b.get(owner)??null)).sort()}
const shadowRows=(path,text)=>{if(seeds!==null&&!narrowed&&!generateOnly){const owners=foreignRows(path,text);if(owners.length)shadow.push(path+' rows of '+owners.join(', ')+' differ from the base')}}
// The table admission charges, generated from the base's list and each module's measured curve (never edited by hand).
const frameCosts=generateFrameCosts(root),frameCostsTarget=resolve(root,FRAME_COSTS_PATH)
if(frameCosts!==null){shadowRows(FRAME_COSTS_PATH,frameCosts);if(write)await writeFile(frameCostsTarget,frameCosts);else if(readFileSync(frameCostsTarget,'utf8')!==frameCosts){shadowLine();throw new Error(FRAME_COSTS_PATH+' is stale: run npm run modules:generate')}}
const generated=JSON.stringify({schemaVersion:2,revision:catalog.sourceRevision,modules:selected},null,2)+'\n',target=resolve(root,DOCUMENTS)
shadowRows(DOCUMENTS,generated)
// What --write puts in public/module-media for these modules, in its order (a later file of one name replaces an earlier one).
const mediaRoot=resolve(root,'public/module-media'),media=[]
if(write||syncMedia)for(const document of selected){for(const item of document.media)media.push({destination:document.id+'/'+document.version+'/'+item.path,source:await file(resolve(modules,document.id),item.path),card:false});const thumbnail=await file(resolve(modules,document.id),'presentation/thumbnail.svg').catch(error=>{if(error.code==='ENOENT')return null;throw error});if(thumbnail)media.push({destination:document.id+'/'+document.version+'/presentation/thumbnail.svg',source:thumbnail,card:true})}
const card=svg=>svg.replace(/<text\b[\s\S]*?<\/text>/g,'')
if(write){await mkdir(dirname(target),{recursive:true});await writeFile(target,generated);await rm(mediaRoot,{recursive:true,force:true});for(const item of media){const destination=resolve(mediaRoot,item.destination);await mkdir(dirname(destination),{recursive:true});await copyFile(item.source,destination);if(item.card)await writeFile(destination.replace(/\.svg$/,'.card.svg'),card(await readFile(item.source,'utf8')))}}else if(await readFile(target,'utf8')!==generated){shadowLine();throw new Error('Generated catalog is stale: run `npm run modules:generate` and commit the result.')}
const report={}
let machineModules
try{machineModules=await generateMachineModules({root,write,baseCommit,snapshot,report,scope:generateOnly?{mode:'none'}:{mode:scoped?'changed':'all',seeds,also}})}catch(error){throw blame(error)}
judgedFolders+=report.judged
if(!generateOnly){
requireDistinctThumbnails(root)
unlistedPackages(root)
}
if(baseCommit){const problem=evidenceOnBaseProblem({root,base:baseCommit,snapshot});if(problem)throw new Error(problem)
  // A new version's TESTING.md, and (a draft is still in test, docs/DEVELOPER_WORKFLOW.md) the procedure's record: owed on a draft (scripts/owed.mjs).
  for(const [kind,find] of [['testing-md',testingVersionProblem],['procedure-record',procedureRecordProblem]]){const found=find({root,base:baseCommit,snapshot});if(found&&!owedOrProblem(kind,found).owed)throw new Error(found);if(found)warnOwed(found)}}
shadowLine()
// public/module-media as --write leaves it: files whose bytes differ are copied, files no module names any more are deleted.
if(syncMedia){
 const wanted=new Map()
 for(const item of [...media,...report.media]){wanted.set(item.destination,{source:item.source});if(item.card)wanted.set(item.destination.replace(/\.svg$/,'.card.svg'),{card:item.source})}
 const files=[],folders=[]
 const list=async folder=>{for(const entry of await readdir(folder,{withFileTypes:true}).catch(error=>{if(error.code==='ENOENT')return[];throw error})){const path=resolve(folder,entry.name);if(entry.isDirectory()){folders.push(path);await list(path)}else files.push(path)}}
 await list(mediaRoot)
 for(const path of files)if(!wanted.has(relative(mediaRoot,path).split(sep).join('/')))await rm(path)
 for(const [destination,item] of wanted){const path=resolve(mediaRoot,destination),bytes=item.card?Buffer.from(card(await readFile(item.card,'utf8'))):await readFile(item.source),now=await readFile(path).catch(error=>{if(error.code==='ENOENT')return null;throw error});if(now!==null&&now.equals(bytes))continue;await mkdir(dirname(path),{recursive:true});if(item.card)await writeFile(path,bytes);else await copyFile(item.source,path)}
 for(const folder of folders.reverse())await rmdir(folder).catch(error=>{if(error.code==='ENOTEMPTY'||error.code==='EEXIST')return;throw error})
}
// N, as the budget counts it (scripts/checks.mjs): every Octatrack, elemod and Zoom module folder.
count('judgedFolders',judgedFolders)
console.log('Validated '+documents.size+' Octatrack module folders and '+machineModules+' elemod module folders; '+selected.length+' version-pinned catalog entries; all CPU/DSP/memory gauges populated; every CPU price named or pending; two exact owner-waived utility versions retain untested hardware/unmeasured timing; worst-case cycles, exact memory, hardware test evidence and complete documentation/tutorial/screenshots required for new modules and runtime/resource changes; editorial updates may retain evidence from approved, byte-identical runtime inputs'+(baseCommit?'; version bumps and OT UI publication evidence checked against '+baseCommit:'.'))
