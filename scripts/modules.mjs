import { machineModules as generateMachineModules, requireDistinctThumbnails, unlistedPackages } from './machine-modules.mjs'
import { readFileSync } from 'node:fs'
import { readFile, readdir, mkdir, writeFile, copyFile, rm } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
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
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),modules=resolve(root,'sdk/octatrack/modules')
const args=process.argv.slice(2),write=args.includes('--write'),baseIndex=args.indexOf('--base'),base=baseIndex<0?null:args[baseIndex+1]
if(baseIndex>=0&&!base)throw new Error('--base requires a Git commit/ref')
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:4*1024*1024})
const baseCommit=base?git('rev-parse','--verify',base+'^{commit}').trim():null
const baseCatalogExists=baseCommit&&git('ls-tree','--name-only',baseCommit,'--','sdk/catalog.json').trim()==='sdk/catalog.json'
const previouslyIncluded=baseCommit?new Set(baseCatalogExists?JSON.parse(git('show',baseCommit+':sdk/catalog.json')).modules.map(item=>item.id):[]):null
const json=async path=>JSON.parse(await readFile(path,'utf8'))
const baselineBytes=await readFile(resolve(root,BASELINE_PATH),'utf8'),baseline=parseQualificationBaseline(JSON.parse(baselineBytes))
const waiverBytes=await readFile(resolve(root,WAIVERS_PATH),'utf8'),waivers=parseReleaseWaivers(JSON.parse(waiverBytes))
if(baseCommit&&git('ls-tree','--name-only',baseCommit,'--',WAIVERS_PATH).trim()===WAIVERS_PATH&&git('show',baseCommit+':'+WAIVERS_PATH)!==waiverBytes)throw new Error('Owner utility release waivers are frozen to the two approved versions; updates require full qualification.')
const usbWaiverBytes=await readFile(resolve(root,USB_WAIVERS_PATH),'utf8').catch(error=>{if(error.code==='ENOENT')return null;throw error});if(usbWaiverBytes!==null)parseUsbPackageWaivers(JSON.parse(usbWaiverBytes))
if(baseCommit&&git('ls-tree','--name-only',baseCommit,'--',USB_WAIVERS_PATH).trim()===USB_WAIVERS_PATH&&git('show',baseCommit+':'+USB_WAIVERS_PATH)!==usbWaiverBytes)throw new Error('Owner USB package waivers are frozen to their exact versions and hashes; a change needs the owner\'s review of this check.')
if(baseCommit&&git('ls-tree','--name-only',baseCommit,'--',BASELINE_PATH).trim()===BASELINE_PATH&&git('show',baseCommit+':'+BASELINE_PATH)!==baselineBytes)throw new Error('The existing-module qualification baseline is frozen; new modules and updates must supply qualification evidence, never expand or rewrite exemptions.')
const impactsPath='sdk/module-resource-estimates.json',impactBytes=await readFile(resolve(root,impactsPath),'utf8'),impacts=parseRetainedResourceImpacts(JSON.parse(impactBytes),[...baseline.values()])
if(baseCommit&&git('ls-tree','--name-only',baseCommit,'--',impactsPath).trim()===impactsPath&&git('show',baseCommit+':'+impactsPath)!==impactBytes)throw new Error('Initial resource estimates are pinned to the frozen existing versions; updates require a greater module version and resources.impact in the module manifest.')
async function walk(folder){const paths=[];for(const entry of await readdir(folder,{withFileTypes:true})){if(entry.name==='__pycache__')continue;if(entry.isSymbolicLink())throw new Error('Module symlinks are not allowed: '+entry.name);if(entry.isDirectory())paths.push(...(await walk(resolve(folder,entry.name))).map(p=>entry.name+'/'+p));else paths.push(entry.name)}return paths.sort()}
const documents=new Map()
// Every folder here is held to publication rules, listed or not; point unlisted, unqualified work at the drafts folder.
const listed=new Set((await json(resolve(root,'sdk/catalog.json'))).modules?.map(item=>item.id)??[])
const draftHint=(id,error)=>listed.has(id)?error:new Error(error.message+'. '+id+' is not listed in sdk/catalog.json: keep an unqualified module in sdk/drafts/'+id+'/ (with its notes in CHANGELOG.json there) until it has this evidence; see docs/ADD_A_MODULE.md.',{cause:error})
for(const entry of await readdir(modules,{withFileTypes:true})){
 if(entry.name.startsWith('_')||!entry.isDirectory())continue
 const folder=resolve(modules,entry.name);let document,needsPublicationUi=false
 try{document=parseModuleDocument(await json(resolve(folder,'octamod.module.json')))}catch(error){throw new Error(entry.name+': '+error.message,{cause:error})}
 if(document.id!==entry.name)throw new Error('Module ID must match its folder: '+entry.name)
 for(const path of [document.nativeManifest,'README.md',document.tests.report,document.license.file,document.resources.storage.source,document.resources.processing.source,...(document.resources.cpuPrice?[document.resources.cpuPrice.source]:[]),...(document.resources.cpuMeter?[document.resources.cpuMeter.source]:[]),...qualificationReports(document)])await file(folder,path)
 for(const path of await walk(folder))if(/\.(bin|syx|exe|dll|so|dylib|zip)$/i.test(path))throw new Error('Prohibited firmware/binary file: '+document.id+'/'+path)
 for(const item of document.media){const target=await file(folder,item.path),bytes=await readFile(target),max=(item.captureType==='audio'?12:5)*1024*1024;if(bytes.length<12||bytes.length>max)throw new Error(item.path+': invalid media size');const image=(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes[0]===255&&bytes[1]===216&&bytes[2]===255||bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP');const audio=(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WAVE'||bytes.toString('ascii',0,4)==='OggS'||bytes.toString('ascii',0,3)==='ID3'||bytes[0]===255&&(bytes[1]&224)===224);if(item.captureType==='audio'?!audio:!image)throw new Error(item.path+': media signature/type differs')}
 if(baseCommit){const prefix='sdk/octatrack/modules/'+entry.name+'/',manifestPath=prefix+'octamod.module.json';
  // Where the base holds this module: here, or under sdk/octabam/modules/ before the folders moved (12 November 2026).
  const before=[prefix,'sdk/octabam/modules/'+entry.name+'/'].find(at=>git('ls-tree','--name-only',baseCommit,'--',at+'octamod.module.json').trim()===at+'octamod.module.json'),oldPath=before?before+'octamod.module.json':manifestPath,existed=!!before;const old=existed?parseModuleDocument(JSON.parse(git('show',baseCommit+':'+oldPath))):null;
  // A folder that only moved did not change: its files are compared by content, each named by its path here.
  const blobs=(...args)=>new Map(git(...args).split('\0').filter(Boolean).map(row=>{const tab=row.indexOf('\t');const parts=row.slice(0,tab).split(' ');return[row.slice(tab+1),parts.find(part=>/^[0-9a-f]{40,64}$/.test(part))]}));
  const moved=existed&&before!==prefix?(()=>{const was=new Map([...blobs('ls-tree','-rz',baseCommit,'--',before)].map(([path,sha])=>[prefix+path.slice(before.length),sha])),now=blobs('ls-files','-sz','--',prefix);return[...new Set([...was.keys(),...now.keys()])].filter(path=>was.get(path)!==now.get(path)).concat(git('diff','--name-only','--',prefix).split('\n').filter(Boolean)).join('\n')+'\n'})():null;
  const changedPaths=((moved??git('diff','--name-only',baseCommit,'--',prefix))+git('ls-files','--others','--exclude-standard','--',prefix)).split('\n').filter(Boolean),changed=changedPaths.length>0;const codeChanged=changedPaths.some(path=>path===manifestPath?!old||manifestBuildFields(git('show',baseCommit+':'+oldPath))!==manifestBuildFields(readFileSync(resolve(folder,'octamod.module.json'),'utf8')):!isDocumentationPath('modules/'+entry.name+'/'+path.slice(prefix.length)));if(old&&codeChanged&&compareModuleVersions(document.version,old.version)<=0)throw new Error(document.id+': every code change (source, native manifest, build fields) requires a greater module version than '+old.version+'; documentation and media edits do not');needsPublicationUi=(!old||changed)&&!document.tests.retainedEvidence}
 let qualification
 try {
  try {qualification=await requireFolderQualification(folder,document,baseline,waivers,{root,...(baseCommit?{approvedRef:baseCommit}:{})})}
  catch(error){if(needsPublicationUi)requireModuleUiForPublication(document);throw error}
  if(needsPublicationUi&&qualification!=='owner-approved-update')requireModuleUiForPublication(document)
 } catch(error){
  // A draft pull request is work before its unit test (docs/DEVELOPER_WORKFLOW.md): its missing qualification, captures or approval are
  // reported, not failed, so generation and every later check still run. Marking it ready runs the full check without this.
  if(process.env.MODWERK_EVIDENCE_PENDING!=='1')throw draftHint(document.id,error)
  console.warn((process.env.GITHUB_ACTIONS?'::warning title=Release evidence still to come::':'Release evidence still to come (draft): ')+document.id+': '+error.message)
  qualification='pending'
 }
 const impact=requireModuleResourceImpact(document,['retained','retained-evidence'].includes(qualification)?impacts:undefined,qualification==='retained-evidence'?document.tests.retainedEvidence.moduleVersion:undefined)
 if(qualification==='retained-evidence')console.log(document.id+': retained evidence from '+document.tests.retainedEvidence.moduleVersion+'; runtime and resource inputs unchanged; no new native/hardware qualification required')
 for(const key of ['cpu','dsp','memory'])if(!(await readFile(await file(folder,impact[key].source),'utf8')).trim())throw new Error(document.id+': resource estimate source must be a nonempty local text record')
 document={...document,resources:{...document.resources,impact}}
 documents.set(document.id,document)
}
for(const document of documents.values())requireKnownConflicts('octatrack',document,new Set(documents.keys()))
// The two DSP source gates from octabam (no rep, no label that prefixes another), over every module, platform and base source: scripts/dsp-source-gates.py.
const python=pythonCommand()
try{execFileSync(python,['-B','scripts/dsp-source-gates.py',...(baseCommit?['--base',baseCommit]:[])],{cwd:root,encoding:'utf8',stdio:['ignore','ignore','pipe']})}
catch(error){throw new Error('DSP source gates: '+(error.stderr||error.message).trim().split('\n').filter(line=>line.startsWith('error: ')).join('\n'),{cause:error})}
const catalog=await json(resolve(root,'sdk/catalog.json'))
if(catalog.schemaVersion!==1||!Array.isArray(catalog.modules)||!/^[a-f0-9]{40}$/.test(catalog.sourceRevision))throw new Error('Invalid SDK catalog pin')
// Every module names its CPU price, a machine's the same as its descriptor's reserved[0]; the ones listed before the rule wait on one list that only shrinks (scripts/module-cpu-price.mjs).
const basePending=baseCommit&&git('ls-tree','--name-only',baseCommit,'--',CPU_PRICE_PENDING_PATH).trim()===CPU_PRICE_PENDING_PATH?parseCpuPricePending(git('show',baseCommit+':'+CPU_PRICE_PENDING_PATH)):null
const priceProblems=cpuPriceProblems({root,documents,catalog,pending:readCpuPricePending(root),basePending})
if(priceProblems.length)throw new Error('CPU price ('+priceProblems.length+'): '+priceProblems.join('\n'))
const selected=[],seen=new Set()
for(const item of catalog.modules){const document=documents.get(item.id);if(!document||item.version!==document.version||seen.has(item.id))throw new Error('Catalog must pin each included module exactly once at its declared version: '+item.id);if(typeof item.addedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(item.addedAt)||!Number.isFinite(Date.parse(item.addedAt)))throw new Error('Catalog entry needs addedAt, the UTC time the module was first added (for example 2026-10-05T12:00:00Z): '+item.id);if(previouslyIncluded&&!previouslyIncluded.has(item.id))requireModuleUiForPublication(document);seen.add(item.id);selected.push(document)}
// A release of an effect or a machine carries its instance curve for admission (scripts/module-cpu-price.mjs frameCostStatus).
// What it costs installed and used nowhere, in the frame interrupt and on the CPU meter (atRestStatus): the doctor's line, held here too.
const curveProblems=[...documents.values()].flatMap(document=>[['frame cost',frameCostStatus({root,document})],['cost at rest',atRestStatus({root,document})]].map(([what,status])=>[document.id,what,status])).filter(([,,status])=>status.state==='fail').map(([id,what,status])=>id+': '+what+': '+status.detail+'. Fix: '+status.fix)
if(curveProblems.length&&process.env.MODWERK_EVIDENCE_PENDING!=='1')throw new Error('Module cost ('+curveProblems.length+'): '+curveProblems.join('\n'))
for(const problem of process.env.MODWERK_EVIDENCE_PENDING==='1'?curveProblems:[])console.warn((process.env.GITHUB_ACTIONS?'::warning title=Release evidence still to come::':'Release evidence still to come (draft): ')+problem)
// The table admission charges, generated from the base's list and each module's measured curve (never edited by hand).
const frameCosts=generateFrameCosts(root),frameCostsTarget=resolve(root,FRAME_COSTS_PATH)
if(frameCosts!==null){if(write)await writeFile(frameCostsTarget,frameCosts);else if(readFileSync(frameCostsTarget,'utf8')!==frameCosts)throw new Error(FRAME_COSTS_PATH+' is stale: run npm run modules:generate')}
const generated=JSON.stringify({schemaVersion:2,revision:catalog.sourceRevision,modules:selected},null,2)+'\n',target=resolve(root,'src/catalog/module-documents.json')
if(write){await mkdir(dirname(target),{recursive:true});await writeFile(target,generated);const mediaRoot=resolve(root,'public/module-media');await rm(mediaRoot,{recursive:true,force:true});for(const document of selected){for(const item of document.media){const destination=resolve(mediaRoot,document.id,document.version,item.path);await mkdir(dirname(destination),{recursive:true});await copyFile(await file(resolve(modules,document.id),item.path),destination)}const thumbnail=await file(resolve(modules,document.id),'presentation/thumbnail.svg').catch(error=>{if(error.code==='ENOENT')return null;throw error});if(thumbnail){const destination=resolve(mediaRoot,document.id,document.version,'presentation/thumbnail.svg');await mkdir(dirname(destination),{recursive:true});await copyFile(thumbnail,destination);await writeFile(destination.replace(/\.svg$/,'.card.svg'),(await readFile(thumbnail,'utf8')).replace(/<text\b[\s\S]*?<\/text>/g,''))}}}else if(await readFile(target,'utf8')!==generated)throw new Error('Generated catalog is stale. Run npm run modules:generate and include it in the PR.')
const machineModules=await generateMachineModules({root,write,baseCommit})
requireDistinctThumbnails(root)
unlistedPackages(root)
if(baseCommit){const problem=evidenceOnBaseProblem({root,base:baseCommit})??testingVersionProblem({root,base:baseCommit});if(problem)throw new Error(problem)
  // A draft is still in test (docs/DEVELOPER_WORKFLOW.md): the procedure's record may come later, so it is a warning there.
  const record=procedureRecordProblem({root,base:baseCommit});if(record&&process.env.MODWERK_EVIDENCE_PENDING!=='1')throw new Error(record);if(record)console.warn((process.env.GITHUB_ACTIONS?'::warning title=Release evidence still to come::':'Release evidence still to come (draft): ')+record)}
console.log('Validated '+documents.size+' Octatrack module folders and '+machineModules+' elemod module folders; '+selected.length+' version-pinned catalog entries; all CPU/DSP/memory gauges populated; every CPU price named or pending; two exact owner-waived utility versions retain untested hardware/unmeasured timing; worst-case cycles, exact memory, hardware test evidence and complete documentation/tutorial/screenshots required for new modules and runtime/resource changes; editorial updates may retain evidence from approved, byte-identical runtime inputs'+(baseCommit?'; version bumps and OT UI publication evidence checked against '+baseCommit:'.'))
