import { readFileSync, existsSync } from 'node:fs'; import { pathToFileURL } from 'node:url'
const root=process.cwd(); const { largeSet } = await import(pathToFileURL(root+'/scripts/test-procedure.mjs'))
const rows=JSON.parse(readFileSync('src/engine/assets/octatrack-module-packages.json','utf8')).packages
const conflicts=id=>{ try { return JSON.parse(readFileSync(`sdk/octatrack/modules/${id}/octamod.module.json`,'utf8')).compatibility?.conflicts??[] } catch { return [] } }
const set=largeSet(rows.filter(r=>!r.base&&!r.requiredBase),conflicts); const kept=set.kept??set
console.error(rows.length,'rows',kept.length,'kept; left out:',rows.filter(r=>!kept.includes(r)).map(r=>r.id).join(' '))
console.log(kept.map(r=>`${root}/public/${r.path}`).filter(existsSync).join(','))
