// read-only: the eight Part copies of bank C, hashed the way octatrack-part-state.mjs does; no savepart
import { spawnSync } from 'node:child_process'; import { createHash } from 'node:crypto'
import { copyAt, PART_BYTES, MUTES, TRACK } from '$HOME/coding/modwerk-worktrees/q-abd/scripts/octatrack-part-state.mjs'
const q=[0,1,2,3].flatMap(p=>[false,true].map(s=>`mem:0x${copyAt(2,p,s).toString(16)}:${PART_BYTES}`)).concat(`mem:0x${TRACK.toString(16)}:1`,`mem:0x${MUTES.toString(16)}:4`,'state').join(' ')
const r=spawnSync('node',['scripts/device.mjs','do',q,'--socket','/tmp/modwerk-share.sock'],{encoding:'utf8',maxBuffer:1e8}), h=(r.stdout+r.stderr).split('\n').map(x=>x.trim()).filter(x=>/^[0-9a-f]+$/.test(x))
for(let p=0;p<4;p++) console.log('Part',p+1,...[0,1].map(i=>(i?'saved ':'working ')+createHash('sha256').update(h[2*p+i]||'').digest('hex').slice(0,16)+' '+(h[2*p+i]||'').length/2))
console.log('track',h[8],'mutes',h[9]); console.log((r.stdout+r.stderr).split('\n').filter(x=>/^(stopped|playing)|error/i.test(x)).join('\n'))
