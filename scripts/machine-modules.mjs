// SPDX-License-Identifier: GPL-3.0-or-later
// Standalone validation/generation for the elemod source catalogue and the Zoom pedals' effect files (zdl). Publication
// gates are unchanged.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { readFile, readdir, mkdir, writeFile, copyFile } from 'node:fs/promises'
import { resolve, dirname, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { isVersionNeutralChange } from './change-scope.mjs'
import { loadElemodDependencies, dependencyCollections } from './elemod-dependencies.mjs'
import { requireModwerkDocumentation } from './module-documentation.mjs'
import { resolveModuleFile as file } from '../src/catalog/module-folder.ts'
import { parseMachineProfile } from '../src/devices/machine-contract.ts'
import { parseElemodBuild, parseModwerkModule, requireModwerkPublication } from '../src/catalog/module-contract-v3.ts'
import { compareModuleVersions } from '../src/catalog/versions.ts'
import { requireDistinctHandlers, requireFlaggedOverlaps, requireKnownConflicts } from './conflict-ids.mjs'
import { RETIRED_DIGI_MODULE_IDS } from '../src/devices/retired-digi-modules.ts'
import { USB_AUDIO_LAYOUTS } from '../src/config/usb-audio.ts'
import { requireDistinctZdl, requireZdlBinary, unlistedZdl, zdlPath } from './zdl-binaries.mjs'
const json=async path=>JSON.parse(await readFile(path,'utf8'))
async function walk(folder){const paths=[];for(const entry of await readdir(folder,{withFileTypes:true})){if(entry.name==='__pycache__')continue;if(entry.isSymbolicLink())throw new Error('Module symlinks are not allowed: '+entry.name);if(entry.isDirectory())paths.push(...(await walk(resolve(folder,entry.name))).map(p=>entry.name+'/'+p));else paths.push(entry.name)}return paths.sort()}
// Nothing in _submissions/ reaches the library, so a merged submission never goes live: a pull request may only move one out.
export function requireNoSubmissions(root,baseCommit){
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:4*1024*1024}),spec=':(glob)sdk/*/modules/_submissions/**'
 const paths=(git('diff','--name-only','--diff-filter=d',baseCommit,'--',spec)+git('ls-files','--others','--exclude-standard','--',spec)).trim().split('\n').filter(Boolean)
 if(paths.length)throw new Error(paths[0]+': _submissions/ takes no new modules or changes, because nothing there goes live. Put the module in modules/<id> with its pinned .elemod package and release notes, and it is live once merged (sdk/machines/analog-rytm-mkii/README.md#create-a-mod; npm run module:doctor -- <id> names what is missing).')
}
// The template's thumbnail is scaffolding, and the library card shows whatever the folder holds, so a library module must replace it.
export const PLACEHOLDER_THUMBNAIL=/REPLACE THIS THUMBNAIL|Original placeholder from the Modwerk SDK template/
export function requireOriginalThumbnail(label,item,svg){
 if(PLACEHOLDER_THUMBNAIL.test(svg)||PLACEHOLDER_THUMBNAIL.test(item.source))throw new Error(label+': '+item.path+' is still the SDK template\'s placeholder thumbnail. Draw an original 320x192 one in the shared signal-art style, and give its media entry a real alt and source (docs/ADD_A_MODULE.md#module-thumbnail-style).')
}
// Every module draws its own card: a thumbnail copied from another module (Envelopes from Env Reset Amp, #1291) passes the placeholder
// rule. The same module on two machines, or a draft beside its listed folder, may share one.
const THUMBNAIL=/^sdk\/(?:drafts\/([^/]+)|[^/]+\/modules\/(?:_submissions\/)?([^/]+))\/(?:media|presentation)\/thumbnail\.svg$/
export function copiedThumbnail(files){
 const byHash=new Map()
 for(const {path,sha256} of files){const match=THUMBNAIL.exec(path);if(!match)continue;const id=match[1]??match[2];if(!byHash.has(sha256))byHash.set(sha256,[]);byHash.get(sha256).push({path,id})}
 for(const group of byHash.values())if(new Set(group.map(item=>item.id)).size>1)return group[group.length-1].path+' is the same file as '+group.find(item=>item.id!==group[group.length-1].id).path+'. Draw this module its own 320x192 thumbnail in the shared signal-art style (docs/ADD_A_MODULE.md#module-thumbnail-style).'
 return null
}
const folders=(root,path)=>existsSync(resolve(root,path))?readdirSync(resolve(root,path),{withFileTypes:true}).filter(entry=>entry.isDirectory()).map(entry=>path+'/'+entry.name):[]
export function requireDistinctThumbnails(root){
 const listed=folders(root,'sdk').flatMap(top=>top==='sdk/drafts'?[top]:[top+'/modules',top+'/modules/_submissions']).flatMap(base=>folders(root,base))
  .flatMap(folder=>['media','presentation'].map(sub=>folder+'/'+sub+'/thumbnail.svg')).filter(path=>THUMBNAIL.test(path)&&existsSync(resolve(root,path)))
 const problem=copiedThumbnail(listed.map(path=>({path,sha256:createHash('sha256').update(readFileSync(resolve(root,path))).digest('hex')})))
 if(problem)throw new Error(problem)
}
// A module update replaces its USB package: the site serves only what a package row names, so an older file is a stale download (#971).
export function unlistedPackages(root){
 const named=new Set(),walk=value=>{if(typeof value==='string'&&value.endsWith('.mwrm'))named.add(value);else if(value&&typeof value==='object')Object.values(value).forEach(walk)}
 const rows=resolve(root,'src/engine/assets/octatrack-module-packages.json')
 if(!existsSync(rows))return // a repository without USB packages, such as a minimal test fixture
 const manifest=JSON.parse(readFileSync(rows,'utf8'))
 walk(manifest.packages)
 for(const key of ['configurable', 'configurable-0.4.2', 'configurable-0.4.1', 'configurable-0.4', 'configurable-0.3', ...USB_AUDIO_LAYOUTS.map(layout=>layout.id)]){
  const path=manifest.usbAudio?.[key]?.path
  if(typeof path==='string' && path.endsWith('.mwrm'))named.add(path)
 }
 const files=folders(root,'public/octatrack-modules').flatMap(folder=>readdirSync(resolve(root,folder)).filter(name=>name.endsWith('.mwrm')).map(name=>folder+'/'+name))
 const stale=files.filter(path=>!named.has(path.replace(/^public\//,'')))
 if(stale.length)throw new Error(stale.join(', ')+': no package row names '+(stale.length>1?'these':'this')+' any more. A module update deletes its previous package: git rm '+stale.join(' '))
}
// The publication gate (measured memory and load, author-hardware evidence, screenshots) judges every new library version, as on the
// Octatrack; versions already published before 9 November 2026 keep their place until their next update (owner, 8 November 2026).
export const publishesNewVersion=({inLibrary,baseVersion,version})=>inLibrary&&baseVersion!==version
export async function machineModules({root,write=false,baseCommit=null,includeDrafts=false}) {
if(includeDrafts&&write)throw new Error('Draft validation cannot publish generated library metadata')
if(baseCommit)requireNoSubmissions(root,baseCommit)
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:4*1024*1024})
// Machines on module contract v3 (elemod): the same folder rules, checked against each machine profile.
const machineProfiles=[]
// Repositories without machine profiles (such as minimal test fixtures) have no elemod machines.
for(const entry of await readdir(resolve(root,'sdk/machines'),{withFileTypes:true}).catch(error=>{if(error.code==='ENOENT')return [];throw error}))if(entry.isDirectory())machineProfiles.push(parseMachineProfile(await json(resolve(root,'sdk/machines',entry.name,'machine.json'))))
let machineModules=0
const machineDocuments=[],machineDependencies=[],handlerModules=[]
let verifyRollback
const sectionSlots=new Map()
for(const machine of machineProfiles.filter(profile=>profile.sdk?.platform==='elemod'||profile.sdk?.platform==='zdl')){
 // A Zoom effect is a prebuilt file: no build.json, core interface, dependencies or patch sites.
 const zdl=machine.sdk.platform==='zdl'
 const folderRoot=resolve(root,machine.sdk.modules),published=machine.sdk.catalog?(await json(resolve(root,machine.sdk.catalog))).modules:[]
 const dependencies=zdl?new Map():await loadElemodDependencies(root,machine)
 // The configurator follows each module's requires through these, so a clash between what two modules build on is refused at the pick.
 for(const {document} of dependencies.values())machineDependencies.push({machine:machine.id,id:document.id,name:document.name,requires:document.compatibility.requires,conflicts:document.compatibility.conflicts})
 const roots=[folderRoot,...(includeDrafts?[resolve(folderRoot,'_submissions')]:[])]
 const entries=[]
 for(const dir of roots)for(const entry of await readdir(dir,{withFileTypes:true}).catch(error=>{if(error.code==='ENOENT'&&dir!==folderRoot)return [];throw error}))entries.push({entry,dir})
 // User-visible modules may also provide tables; include forward dependencies.
 for(const {entry,dir} of entries){
  if(!entry.isDirectory()||entry.name.startsWith('_'))continue
  if(dependencies.has(entry.name))throw new Error('Module duplicates a dependency: '+entry.name)
  const folder=resolve(dir,entry.name),document=parseModwerkModule(await json(await file(folder,'modwerk.module.json')),machineProfiles)
  dependencies.set(entry.name,{folder,document,build:zdl?null:parseElemodBuild(await json(await file(folder,document.platform.build)),document)})
 }
 const core=machine.sdk.core?.path?await json(resolve(root,machine.sdk.core.path,'interface.json')):null
 for(const {entry,dir} of entries){
  if(!entry.isDirectory()||entry.name.startsWith('_'))continue
  const folder=resolve(dir,entry.name),label=machine.id+'/'+entry.name;let document
  try{document=parseModwerkModule(await json(resolve(folder,'modwerk.module.json')),machineProfiles)}catch(error){throw new Error(label+': '+error.message,{cause:error})}
  if(document.id!==entry.name||document.machine!==machine.id)throw new Error(label+': module id and machine must match its folder')
  let newVersion=false
  if(baseCommit){
   const prefix=relative(root,dir).split(sep).join('/')+'/'+entry.name+'/',oldPath=prefix+'modwerk.module.json'
   const baseText=git('ls-tree','--name-only',baseCommit,'--',oldPath).trim()===oldPath?git('show',baseCommit+':'+oldPath):null
   newVersion=publishesNewVersion({inLibrary:dir===folderRoot,baseVersion:baseText===null?null:JSON.parse(baseText).version,version:document.version})
   const changedPaths=(git('diff','--name-only',baseCommit,'--',prefix)+git('ls-files','--others','--exclude-standard','--',prefix)).trim().split('\n').filter(Boolean),changed=changedPaths.length>0
   if(changed&&!document.tests.documentation)throw new Error(label+': new and updated modules require complete documentation, tutorial and capture provenance')
   if(baseText!==null){
    const old=JSON.parse(baseText),order=compareModuleVersions(document.version,old.version)
    const codeChanged=changedPaths.some(path=>!isVersionNeutralChange({path,before:path===oldPath?baseText:'',after:path===oldPath?readFileSync(resolve(folder,'modwerk.module.json'),'utf8'):''}))
    if(order<0&&!zdl&&dir===folderRoot){
     verifyRollback??=(await import('./published-elemod-rollback.mjs')).publishedElemodRollback(root,baseCommit)
     await verifyRollback(document,prefix)
    }else if(codeChanged&&order<=0)throw new Error(label+': every code or behaviour update requires a greater module version than '+old.version+'; documentation, media and compatibility.conflicts edits do not')
   }
  }
  const build=zdl?null:parseElemodBuild(await json(await file(folder,document.platform.build)),document)
  // The pull-request check (--base) holds every Zoom effect to its vendored file; locally a newly scaffolded one passes npm ci's
  // prepare until its release is vendored, but a file that is there must match.
  if(zdl&&(baseCommit||existsSync(resolve(root,zdlPath(document)))))requireZdlBinary(root,label,document)
  // a conflict may still name a module the library retired: its package carries the flag, and nothing is left to clash with
  requireKnownConflicts(machine.id,document,new Set([...dependencies.keys(),...(RETIRED_DIGI_MODULE_IDS[machine.id]??[])]))
  // Modules may use only what their machine's core interface provides.
  if(core){const events=new Set(core.events.map(event=>event.name)),tables=new Set([...core.tables.map(table=>table.name),...dependencyCollections(document,build,dependencies)])
   for(const entry of build.subscribe)if(!events.has(entry.event)&&!tables.has(entry.event))throw new Error(label+': '+entry.event+' is not an event of the '+machine.name+' core interface '+core.interface)
   for(const entry of build.contribute)if(!events.has(entry.to)&&!tables.has(entry.to))throw new Error(label+': '+entry.to+' is not a table of the '+machine.name+' core interface '+core.interface)}
  // A send effect on the Rytm base takes one id from the machine's registry, and its record carries that id.
  if(build?.contribute.some(entry=>entry.to==='mw_fx')){
   const ids=Object.entries((await json(resolve(root,'sdk/machines',machine.id,'fx-ids.json'))).ids).filter(([,id])=>id===document.id).map(([n])=>Number(n))
   const said=(await Promise.all(build.sources.map(async path=>readFile(await file(folder,path),'utf8')))).join('\n').match(/MW_FX_ABI,\s*\d+/g)?.map(text=>Number(text.split(',')[1]))??[]
   if(ids.length!==1||!(ids[0]>=1&&ids[0]<=63)||said.length!==1||said[0]!==ids[0])throw new Error(label+': a send effect takes one id, 1 to 63, from sdk/machines/'+machine.id+'/fx-ids.json, and its record (MW_FX_ABI, id, ...) carries it')
  }
  // A digital voice machine on the Rytm base (mw_voices, ev_sound_applied: the voices and send-bus variants) is listed in
  // voice-modules.json, so the site builds its sets on voices, or on send-bus beside a send effect. The voices variant has
  // no send bus, so such a module uses none of the bus's code (mw_send_*, the sequencer's time mw_fx_clock and its
  // helpers mw_fx_rate, mw_fx_onepole, mw_fx_tempo): the set would not link on voices.
  if(build?.contribute.some(entry=>entry.to==='mw_voices')||build?.subscribe.some(entry=>entry.event==='ev_sound_applied')){
   const listed=(await json(resolve(root,'sdk/machines',machine.id,'voice-modules.json'))).ids
   if(!listed.includes(document.id))throw new Error(label+': a digital voice machine (mw_voices, ev_sound_applied) is listed in sdk/machines/'+machine.id+'/voice-modules.json, so the site builds it on the voices base')
   const bus=(await Promise.all(build.sources.map(async path=>readFile(await file(folder,path),'utf8')))).join('\n').match(/\bmw_(?:send_\w+|clk|clock_\w+|fx_(?:clock|step|rate|onepole|tempo))\b/)
   if(bus)throw new Error(label+': a digital voice machine builds on the voices base, which has no send bus, so it cannot use '+bus[0]+'; propose moving what it needs into the base\'s common part first')
  }
  // A machine's section in the Rytm base's machine list (mw_machine_sections): four bytes with no relocation, from the module
  // that adds the machine, naming its slot and a section stock files machines under; no two modules name one slot.
  for(const entry of build?.contribute.filter(entry=>entry.to==='mw_machine_sections')??[]){
   const bytes=entry.data.match(/../g).map(pair=>parseInt(pair,16)),key=machine.id+':'+bytes[0]
   if(entry.relocs.length||bytes.length!==4||bytes[0]<34||bytes[0]>43||![1,2,4,5,6,7,8,9,10,11].includes(bytes[1])||bytes[2]||bytes[3]||!build.contribute.some(other=>other.to==='core_machines'))throw new Error(label+': a mw_machine_sections entry is four bytes with no relocation: the slot (34 to 43) of the machine the module adds through core_machines, a stock section (1 BD, 2 SD, 4 CP, 5 BT, 6 RS, 7 HH, 8 CY, 9 CB, 10 UT, 11 SY) and two zero bytes')
   if(sectionSlots.has(key))throw new Error(label+': '+sectionSlots.get(key)+' already names the section of machine slot '+bytes[0])
   sectionSlots.set(key,document.id)
  }
  const media=document.media.map(item=>item.path),reports=document.evidence.reports
  for(const path of ['README.md',document.tests.report,document.license.file,...(build?.sources??[]),...media,...reports,...(zdl?document.platform.pedals.map(pedal=>pedal.report).filter(Boolean):[])])await readFile(await file(folder,path)).catch(()=>{throw new Error(label+': missing '+path)})
  await requireModwerkDocumentation(folder,document)
  // Only the pull-request check (--base) refuses it: a newly scaffolded module must still pass npm ci's prepare while its developer draws one.
  if(baseCommit&&dir===folderRoot)for(const item of document.media)if(item.kind==='thumbnail')requireOriginalThumbnail(label,item,await readFile(await file(folder,item.path),'utf8'))
  for(const path of await walk(folder))if(/\.(bin|syx|elemod|exe|dll|so|dylib|zip|img|hex)$/i.test(path))throw new Error('Prohibited firmware/binary file: '+label+'/'+path)
  if(published.some(item=>item.id===document.id)||newVersion){try{requireModwerkPublication(document, zdl ? await json(resolve(root,'sdk/approvals/zoom-release-waivers.json')) : undefined)}catch(error){throw new Error(label+': '+error.message+(newVersion?' (every new library version passes the publication gate: docs/ADD_A_MODULE.md#digitakt-and-digitone)':''),{cause:error})}}
  if(write)for(const item of document.media){const destination=resolve(root,'public/module-media',machine.id+'-'+document.id,document.version,item.path);await mkdir(dirname(destination),{recursive:true});await copyFile(await file(folder,item.path),destination);if(item.kind==='thumbnail'&&item.path.endsWith('.svg'))await writeFile(destination.replace(/\.svg$/,'.card.svg'),(await readFile(destination,'utf8')).replace(/<text\b[\s\S]*?<\/text>/g,''))}
  // Only addresses and lengths are needed by the planner; never include stock bytes.
  const patchSites=!build?{}:Object.fromEntries(Object.entries(build.releases).map(([release,value])=>[release,[...value.sites,...(build.derive?.releases.includes(release)?build.derive.callSites:[])].map(({addr,len})=>({addr,len}))]))
  machineDocuments.push({...document,patchSites});machineModules++
  if(build)handlerModules.push({machine:machine.id,id:document.id,version:document.version,compatibility:document.compatibility,handlers:build.subscribe.map(entry=>entry.fn)})
 }
}
// Two mods that patch overlapping bytes on a release both support never link together: one must flag the other.
if(!includeDrafts)requireFlaggedOverlaps(machineDocuments)
// ... and two that subscribe a handler of one name export it twice, which the linker refuses (#2487).
if(!includeDrafts)requireDistinctHandlers(handlerModules)
const zoomEffects=machineDocuments.filter(document=>document.platform.kind==='zdl')
requireDistinctZdl(zoomEffects)
if(!includeDrafts)unlistedZdl(root,zoomEffects)
// The website lists every machine's modules from the same validated folders.
for(const list of [machineDocuments,machineDependencies])list.sort((a,b)=>a.machine.localeCompare(b.machine)||a.id.localeCompare(b.id))
const machineTarget=resolve(root,'src/catalog/machine-modules.json'),machineGenerated=JSON.stringify({schemaVersion:3,modules:machineDocuments,dependencies:machineDependencies},null,2)+'\n'
// Generated, not committed, so module PRs never edit the same lines; rewritten only when it changed.
if(!includeDrafts&&(await readFile(machineTarget,'utf8').catch(()=>''))!==machineGenerated)await writeFile(machineTarget,machineGenerated)
return machineModules
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),args=process.argv.slice(2),i=args.indexOf('--base')
 if(i>=0&&!args[i+1])throw new Error('--base requires a ref')
 const baseCommit=i<0?null:execFileSync('git',['rev-parse','--verify',args[i+1]+'^{commit}'],{cwd:root,encoding:'utf8'}).trim()
 console.log('Validated '+await machineModules({root,write:args.includes('--write'),baseCommit,includeDrafts:args.includes('--drafts')})+' elemod and zdl module folders')
}
