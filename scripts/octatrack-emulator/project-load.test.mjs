// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest'
import { emulatorArgs } from './session.mjs'

it('mounts a supplied card so ot_emu loads the named project, including with both DSP cores running', () => {
  for (const dsp of [false, true]) {
    const boot = { image: 'MAIN.raw', bench: 'bench.sock', dsp }
    const args = emulatorArgs({ ...boot, card: 'copy.img', set: 'SET1', project: 'TEST PROJECT' })
    expect(args).toContain('--mount')
    expect(args[args.indexOf('--project') + 1]).toBe('TEST PROJECT')
    expect(emulatorArgs(boot)).not.toContain('--mount')
  }
})
