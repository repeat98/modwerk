// SPDX-License-Identifier: GPL-3.0-or-later
// Local build from a developer-supplied OS. Only Modwerk sources enter the compiler.
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { createHash } from 'node:crypto'
import base from '../sdk/syntakt/core/base.json' with { type: 'json' }
import usbLink from '../sdk/syntakt/core/usb-link.json' with { type: 'json' }
import probe from '../sdk/syntakt/core/probe.json' with { type: 'json' }
import stockMap from '../sdk/syntakt/core/stock-map.json' with { type: 'json' }
import { readEle3Syx, sectionImage } from '../src/engine/elektron/ele3.ts'
import { buildSyntaktBase, SYNTAKT_BASE_DDR, syntaktBasePackage } from '../src/engine/elektron/syntakt.ts'
import { elfToElemod } from './elemod-elf.mjs'

const { values: args } = parseArgs({ options: {
  firmware: { type: 'string' }, out: { type: 'string' }, elemod: { type: 'boolean' },
  'verify-stream': { type: 'boolean' }, 'usb-link': { type: 'boolean' }, 'usb-diagnostics': { type: 'boolean' },
} })
if (!args.firmware || !args.out) throw new Error('Usage: verify-syntakt-base.mjs --firmware Syntakt_OS1.42.syx --out LOCAL_DIR [--elemod] [--verify-stream] [--usb-link | --usb-diagnostics]')
const diagnostics = args['usb-diagnostics'] ? usbLink.diagnostics : undefined
const usb = diagnostics || args['usb-link']

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const source = import.meta.dirname + '/../sdk/syntakt/core'
const cross = process.env.MODWERK_CROSS ?? 'm68k-elf-'
const run = (tool, argv) => execFileSync(cross + tool, argv, { encoding: 'utf8' })
const python = process.env.MODWERK_PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3')
const raw = await readFile(args.firmware), identity = stockMap.releases[base.release]
const work = mkdtempSync(resolve(tmpdir(), 'modwerk-syntakt-base-'))
try {
  const boot = resolve(work, 'base.o'), samples = resolve(work, 'stock-samples.o')
  const elf = resolve(work, 'linked.o'), script = resolve(work, 'sections.ld')
  await writeFile(script, `SECTIONS {
    .boot 0 : { *(.boot) }
    .run 0 : { *(.run) *(.text*) *(.rodata*) *(.data*) }
    .bss 0 : { *(.bss*) *(COMMON) }
    /DISCARD/ : { *(.comment) *(.note*) *(.gnu.attributes) }
  }\n`)
  run('as', ['-mcpu=54455', '-o', boot, resolve(source, 'base.s')])
  const compile = (file, output, defines = []) => run('gcc', ['-mcpu=54455', '-Os', '-ffreestanding', '-fno-builtin', '-fno-pic', '-fno-pie',
    '-fno-unwind-tables', '-fno-asynchronous-unwind-tables', '-Wall', '-Wextra', '-Werror',
    ...defines, '-c', resolve(source, file), '-o', output])
  compile('stock-samples.c', samples)
  const objects = [boot, samples]
  const bindings = { ...base.bindings, mw_stock_resume: probe.releases[base.release].boot.resume,
    ...(usb ? usbLink.bindings : {}), ...diagnostics?.bindings }
  if (usb) {
    const hooks = resolve(work, 'usb-hooks.o'), identity = resolve(work, 'usb-identity.o')
    const defines = diagnostics ? ['-DMW_SYNTAKT_DIAG_BUILD=0x' + Buffer.from(diagnostics.label).toString('hex') + 'u'] : []
    run('as', ['-mcpu=54455', '-o', hooks, resolve(source, 'usb-hooks.s')])
    compile('usb-identity.c', identity, defines)
    objects.push(hooks, identity)
    if (diagnostics) {
      const log = resolve(work, 'usb-diagnostics.o')
      compile('usb-diagnostics.c', log, defines)
      objects.push(log)
    }
  }
  const definitions = Object.entries(bindings).map(([symbol, address]) => '--defsym=' + symbol + '=' + address)
  run('ld', ['-r', '-T', script, ...definitions, '-o', elf, ...objects])

  const compiled = await readFile(elf)
  // elemod uses its existing "core" slot for the sole object carrying .boot.
  const document = { id: 'core', version: diagnostics?.version ?? (usb ? usbLink.version : base.version), name: 'Modwerk Syntakt base', category: 'system',
    presentation: { summary: 'Resident RAM and stock sample streaming on Syntakt OS 1.42.' },
    author: { github: 'GSM1980' }, license: { spdx: 'GPL-3.0-or-later' }, compatibility: { requires: [], conflicts: [] } }
  const build = { weak: [], subscribe: [], contribute: [], collections: {}, copied: [], regions: [], claims: [], requires: [] }
  const target = { device: 'syntakt', os: base.release, syx_sha256: identity.syxSha256,
    section3_sha256: identity.mainSha256, section3_len: identity.mainLength }
  const core = elfToElemod(compiled, document, build, target)
  const checks = {}
  const verifyLinked = async linked => {
    if (usb) {
      const regression = execFileSync(python, ['-B', import.meta.dirname + '/verify-syntakt-usb-identity.py', diagnostics?.label ?? usbLink.label],
        { input: linked.image, encoding: 'utf8' })
      checks.usbEmulator = JSON.parse(regression)
      console.log('Experimental Syntakt USB link passed ' + checks.usbEmulator.length + ' cases.')
    }
    if (args['verify-stream']) {
      const audio = readEle3Syx(raw).stored.get(7)
      if (!audio) throw new Error('Missing stock AUDIO section.')
      await writeFile(resolve(work, 'main.bin'), linked.image)
      await writeFile(resolve(work, 'audio.bin'), sectionImage(audio))
      await writeFile(resolve(work, 'layout.json'), JSON.stringify(linked.layout))
      const regression = execFileSync(python, [import.meta.dirname + '/verify-syntakt-stock-stream.py', work],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
      checks.emulator = JSON.parse(regression)
      console.log('Stock sender and AUDIO parser passed ' + checks.emulator.length + ' cases.')
    }
  }
  const { release, syx, linked, writes, facts, stockMargin } = await buildSyntaktBase(raw, core, undefined, verifyLinked)
  const report = {
    release, stockSha256: sha(raw), imageSha256: sha(linked.image), syxSha256: sha(syx),
    compiler: run('gcc', ['--version']).split(/\r?\n/)[0],
    reserve: SYNTAKT_BASE_DDR, layout: linked.layout, writes, facts, stockMargin, hardware: 'not tested', ...checks,
  }
  await mkdir(args.out, { recursive: true })
  await writeFile(resolve(args.out, 'syntakt-' + release + '-base.syx'), syx)
  await writeFile(resolve(args.out, 'syntakt-base.json'), JSON.stringify(report, null, 2) + '\n')
  if (args.elemod) {
    const bytes = JSON.stringify(syntaktBasePackage(core)) + '\n'
    await writeFile(resolve(args.out, 'modwerk-base-syntakt-dev-' + sha(bytes).slice(0, 8) + '.elemod'), bytes)
  }
  console.log('Syntakt ' + release + ' base: ' + linked.layout.ddrSpare + ' bytes free in 64 KiB; ' +
    facts.inplaceGap + ' bytes of in-place depack margin; ' + writes.sites + ' guarded sites.')
} finally {
  rmSync(work, { recursive: true, force: true })
}
