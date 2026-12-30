// A digital voice machine on the Rytm base (mw_voices) that follows the track's AMP (ev_amp_record) must also go quiet when
// the AMP is idle. A hold or a choke can go straight to idle (state a2+0 is -1, the record 0/0) and send no fall, so a voice
// that waits only for the fall renders for good: heard by nobody, paid by every other track. SY RAVE 0.1.0 did that on a
// unit, and SY KEYS copied the same gate. This reads the source for the test; the module's own host test proves it.
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const NAME = 'voice idle'
// Released before this check, with the fault still in: named here, not failed, until that version is replaced.
const KNOWN = { 'mono-synth': '0.1.0-experimental' }
const IDLE = /\b\w*state\w*(?:\s*\[[^\]]*\])*\s*(?:<\s*0\b|<=\s*-\s*1\b|==\s*-\s*1\b)/

const withoutComments = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')

// The doctor's line, or null for a module this does not concern.
export function checkRytmVoiceIdle(folder, { id, version }) {
  const path = resolve(folder, 'build.json')
  if (!existsSync(path)) return null
  const build = JSON.parse(readFileSync(path, 'utf8'))
  if (!(build.contribute ?? []).some(entry => entry.to === 'mw_voices') || !(build.subscribe ?? []).some(entry => entry.event === 'ev_amp_record')) return null
  const checks = (build.sources ?? []).filter(source => /\.[ch]$/.test(source)).some(source => IDLE.test(withoutComments(readFileSync(resolve(folder, source), 'utf8'))))
  if (checks) return { state: 'ok', name: NAME, detail: 'the voice stops when the track\'s AMP is idle' }
  const detail = 'the voice follows the AMP but never tests for idle (state below 0), so after a hold or a choke it can render for good'
  if (KNOWN[id] === version) return { state: 'info', name: NAME, detail: detail + '; known in ' + version + ', fix it in the next version' }
  return { state: 'fail', name: NAME, detail, fix: 'in the gate, after the grace of a new hit: if (state < 0) return 0; and a host test of a hold that goes to state -1 (rave-stab\'s ra_gate.c and tools/host_test.c)' }
}
