// SPDX-License-Identifier: MIT
// Link for sizing only. No slot is reserved and this does not emit a USB image.
import { Buffer } from 'node:buffer'
import console from 'node:console'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { argv } from 'node:process'
import { buildEffects, readEffect } from '../../../../scripts/dt2-effects.mjs'
import { effectControls } from '../../../../scripts/digitakt-ii-fx-packages.mjs'

const source = import.meta.dirname
const control = join(source, 'controller/src/controls.c')
const effect = readEffect(source)
const expected = effectControls(effect)
if (argv[2] === '--controls') {
  writeFileSync(control, expected)
} else {
  if (readFileSync(control, 'utf8') !== expected) throw new Error('Refresh QVerb controls with --controls')
  execFileSync('cc', ['-Wall', '-Wextra', '-Werror', '-fsyntax-only', '-DMODWERK_FX_PACKAGES',
    '-I' + join(source, '../../../machines/digitakt-ii/include'), control], { stdio: 'inherit' })
  const temp = mkdtempSync(join(tmpdir(), 'qverb-'))
  try {
    cpSync(join(source, 'src'), join(temp, 'src'), { recursive: true })
    execFileSync('python3', ['-B', join(source, 'bank.py'), join(temp, 'src/qverb_bank.h')])
    // Arbitrary offline linker window. Deliberately no load address or slot export.
    const memory = { code: 0x20000010, data: 0x20004000, l2State: 0x20010000, end: 0x20020000 }
    const result = await buildEffects(undefined, undefined, { effect: { ...effect, path: temp }, memory })
    const size = code => result.allocations.filter(a => a.code === code)
      .reduce((n, a) => n + Buffer.byteLength(a.data, 'base64'), 0)
    console.log({ code: size(true), data: size(false), perTrack: result.block, sixteen: result.block * 16 })
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
