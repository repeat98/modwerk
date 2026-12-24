import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkRytmVoiceIdle } from './module-doctor-rytm-voice.mjs'

const made = []
afterEach(() => { for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true }) })

function moduleWith(gate, { voice = true, amp = true } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'rytm-voice-'))
  made.push(folder)
  mkdirSync(join(folder, 'src'))
  writeFileSync(join(folder, 'src/gate.c'), gate)
  writeFileSync(join(folder, 'build.json'), JSON.stringify({ sources: ['src/gate.c'], contribute: voice ? [{ to: 'mw_voices' }] : [], subscribe: amp ? [{ event: 'ev_amp_record' }] : [] }))
  return folder
}
const named = { id: 'new-voice', version: '0.1.0' }

describe('a Rytm digital voice that follows the AMP', () => {
  it('fails when its gate never tests for an idle AMP', () => {
    expect(checkRytmVoiceIdle(moduleWith('int gate(int state) { return state != 3; }'), named)).toMatchObject({ state: 'fail' })
  })
  it('is not satisfied by a comment', () => {
    expect(checkRytmVoiceIdle(moduleWith('// state < 0: idle\n/* state == -1 */\nint gate(void) { return 1; }'), named)).toMatchObject({ state: 'fail' })
  })
  it.each(['if (state < 0) return 0;', 'if (amp.state[v] == -1) return 0;', 'if (state <= -1) return 0;'])('passes with %s', line => {
    expect(checkRytmVoiceIdle(moduleWith('int gate(int state) { ' + line + ' return 1; }'), named)).toMatchObject({ state: 'ok' })
  })
  it('leaves alone a voice that does not follow the AMP, and an AMP module that is no voice', () => {
    expect(checkRytmVoiceIdle(moduleWith('', { amp: false }), named)).toBeNull()
    expect(checkRytmVoiceIdle(moduleWith('', { voice: false }), named)).toBeNull()
  })
  it('passes SY RAVE, and names SY MONO\'s released version without failing it', () => {
    const modules = resolve(import.meta.dirname, '../sdk/analog-rytm-mkii/modules')
    expect(checkRytmVoiceIdle(join(modules, 'rave-stab'), { id: 'rave-stab', version: '0.2.0-experimental' })).toMatchObject({ state: 'ok' })
    expect(checkRytmVoiceIdle(join(modules, 'mono-synth'), { id: 'mono-synth', version: '0.1.0-experimental' })).toMatchObject({ state: 'info' })
    expect(checkRytmVoiceIdle(join(modules, 'mono-synth'), { id: 'mono-synth', version: '0.1.1-experimental' })).toMatchObject({ state: 'fail' })
  })
})
