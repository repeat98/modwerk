// SPDX-License-Identifier: MIT
// Size locally or package with the matching development base. Never stage the bank in Git.
import { Buffer } from 'node:buffer'
import console from 'node:console'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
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
  const packageMode = argv[2] === '--package' && argv.length === 5
  if (argv.length !== 2 && !packageMode) throw new Error('Expected --controls or --package BASE_CHECKOUT OUTPUT_FILE')
  if (readFileSync(control, 'utf8') !== expected) throw new Error('Refresh QVerb controls with --controls')
  execFileSync('cc', ['-Wall', '-Wextra', '-Werror', '-fsyntax-only', '-DMODWERK_FX_PACKAGES',
    '-I' + join(source, '../../../machines/digitakt-ii/include'), control], { stdio: 'inherit' })
  const temp = mkdtempSync(join(tmpdir(), 'qverb-'))
  try {
    cpSync(join(source, 'src'), join(temp, 'src'), { recursive: true })
    execFileSync('python3', ['-B', join(source, 'bank.py'), join(temp, 'src/qverb_bank.h')])
    if (packageMode) {
      // The base owns the DFX1 addresses and capacity checks. Never ship
      // bank bytes or a second copy of the memory map in the module.
      const base = resolve(argv[3])
      const { fxPackage } = await import(pathToFileURL(join(base, 'scripts/digitakt-ii-fx-packages.mjs')).href)
      const data = await fxPackage({ ...effect, path: temp }, 15, base)
      if (data.toString('ascii', 80, 88) !== 'DFX1QVRB' || data.readUInt32BE(88) !== 16)
        throw new Error('Expected a QVerb development package in slot 16')
      writeFileSync(argv[4], data, { mode: 0o600, flag: 'wx' })
      console.log({ bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') })
    } else {
      // Offline sizing remains available without the development base.
      const memory = { code: 0x20000010, data: 0x2000c000, l2State: 0x20018000, end: 0x20020000 }
      const result = await buildEffects(undefined, undefined, { effect: { ...effect, path: temp }, memory })
      const size = code => result.allocations.filter(a => a.code === code)
        .reduce((n, a) => n + Buffer.byteLength(a.data, 'base64'), 0)
      console.log({ code: size(true), data: size(false), perTrack: result.block, sixteen: result.block * 16 })
    }
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
