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
import mainHooks from '../sdk/syntakt/core/main-hooks.json' with { type: 'json' }
import usbLink from '../sdk/syntakt/core/usb-link.json' with { type: 'json' }
import probe from '../sdk/syntakt/core/probe.json' with { type: 'json' }
import stockMap from '../sdk/syntakt/core/stock-map.json' with { type: 'json' }
import machine from '../sdk/machines/syntakt/machine.json' with { type: 'json' }
import { readEle3Syx, sectionImage } from '../src/engine/elektron/ele3.ts'
import { buildSyntaktBase, SYNTAKT_BASE_DDR, syntaktBasePackage } from '../src/engine/elektron/syntakt.ts'
import { elfToElemod } from './elemod-elf.mjs'
import { checkSyntaktEvents } from '../sdk/machines/syntakt/events.mjs'

const { values: args } = parseArgs({ options: {
  firmware: { type: 'string' }, out: { type: 'string' }, elemod: { type: 'boolean' },
  'verify-stream': { type: 'boolean' }, 'usb-link': { type: 'boolean' }, 'module-probe': { type: 'boolean' },
  'main-hooks': { type: 'boolean' }, 'reproduce-mwh3': { type: 'boolean' }, 'reproduce-mwh4': { type: 'boolean' }, 'panel-activity': { type: 'boolean' },
} })
if (!args.firmware || !args.out) throw new Error('Usage: verify-syntakt-base.mjs --firmware Syntakt_OS1.42.syx --out LOCAL_DIR [--elemod] [--verify-stream] [--usb-link | --module-probe | --main-hooks [--reproduce-mwh3 | --reproduce-mwh4] | --panel-activity]')
const panel = args['panel-activity'], ui = args['main-hooks'] || panel
const mwh3 = args['reproduce-mwh3'], mwh4 = args['reproduce-mwh4']
if ((mwh3 || mwh4) && (!args['main-hooks'] || panel || (mwh3 && mwh4))) throw new Error('Choose one historical build with --main-hooks.')
const moduleProbe = args['module-probe'] || ui, usb = args['usb-link'] || moduleProbe
const events = ui ? checkSyntaktEvents() : []
const budget = name => {
  const entry = machine.sdk.budgets.find(item => item.name === name)
  if (!Number.isSafeInteger(entry?.value) || entry.value < 1) throw new Error('Invalid Syntakt budget: ' + name)
  return entry.value
}
const historical = mwh3 ? mainHooks.legacy : mwh4 ? mainHooks.mwh4 : null
const variant = historical ?? (panel ? mainHooks.panelActivity : ui ? mainHooks : moduleProbe ? usbLink.moduleProbe : usb ? usbLink : base)
const moduleImageBudget = panel ? budget('Module image and BSS') : historical?.imageBudget ?? mainHooks.imageBudget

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
  const compile = (file, output, options = []) => run('gcc', ['-mcpu=54455', '-Os', '-ffreestanding', '-fno-builtin', '-fno-pic', '-fno-pie',
    '-fno-unwind-tables', '-fno-asynchronous-unwind-tables', '-Wall', '-Wextra', '-Werror',
    ...options, '-c', resolve(source, file), '-o', output])
  compile('stock-samples.c', samples)
  const objects = [boot, samples]
  const bindings = { ...base.bindings, mw_stock_resume: probe.releases[base.release].boot.resume,
    ...(usb ? usbLink.bindings : {}), ...(moduleProbe ? { ...base.plusdriveBindings, ...usbLink.moduleProbe.bindings } : {}),
    ...(ui ? mainHooks.bindings : {}) }
  const moduleFlags = ['-ffunction-sections', '-fdata-sections', '-I', work, '-I', resolve(source, '../../runtime/upload'),
    '-DMODWERK_SYNTAKT_MODULES', '-DMODWERK_RUNTIME_SETS', '-DMODWERK_RUNTIME_SET_COSTS', '-DMODWERK_CACHED_MODULES', '-DMODWERK_RUNTIME_IMAGE_EXTERNAL',
    '-DRUNTIME_MODULES=' + (ui ? budget('Runtime module slots') : 2) + 'u',
    '-DRUNTIME_POOL_BYTES=' + (ui ? budget('Module pool') : 2048) + 'u',
    '-DRUNTIME_IMAGE_BYTES=' + (ui ? moduleImageBudget : 64) + 'u',
    '-DRUNTIME_MODULE_BYTES=' + moduleImageBudget + 'u']
  if (ui) moduleFlags.push('-I', source, '-DMODWERK_SYNTAKT_MAIN_HOOKS', '-DMODWERK_RUNTIME_EVENTS',
    '-DMW_SYNTAKT_UPLOAD_BYTES=' + budget('Upload staging') + 'u')
  if (panel) moduleFlags.push('-DMODWERK_SYNTAKT_PANEL_ACTIVITY')
  if (mwh3) moduleFlags.push('-DMW_REPRODUCE_MWH3')
  if (mwh4) moduleFlags.push('-DMW_REPRODUCE_MWH4')
  if (usb) {
    const hooks = resolve(work, 'usb-hooks.o'), identity = resolve(work, 'usb-identity.o')
    run('as', ['-mcpu=54455', ...(ui ? ['--defsym=MW_MAIN_HOOKS=1'] : []), '-o', hooks, resolve(source, 'usb-hooks.s')])
    compile('usb-identity.c', identity, moduleProbe ? moduleFlags : [])
    objects.push(hooks, identity)
  }
  if (ui) {
    const sites = resolve(work, 'main-sites.o'), dispatch = resolve(work, 'main-dispatch.o')
    run('as', ['-mcpu=54455', ...(mwh4 ? ['--defsym=MW_REPRODUCE_MWH4=1'] : []), '-o', sites, resolve(source, 'main-hooks.s')])
    compile('main-hooks.c', dispatch, moduleFlags)
    objects.push(sites, dispatch)
  }
  const packageFile = resolve(work, 'module-probe.mwrm')
  let probePackage, moduleSize
  if (panel) {
    if (sha(raw) !== identity.syxSha256) throw new Error('Panel Activity requires official OS 1.42.')
    const main = sectionImage(readEle3Syx(raw).stored.get(3))
    const { addr, len, stockSha256 } = variant.rectangle
    const at = Number(addr) - Number(stockMap.mainLoad)
    if (sha(main.subarray(at, at + len)) !== stockSha256) throw new Error('Unrecognised Syntakt bitmap renderer.')
    const builder = resolve(source, '../modules/_development/panel-activity/build.py')
    moduleSize = JSON.parse(execFileSync(python, ['-X', 'utf8', '-B', builder, cross, packageFile], { encoding: 'utf8' }))
    probePackage = await readFile(packageFile)
    const paddedBytes = Math.ceil(probePackage.length / 4) * 4
    const stagedBytes = 80 + 4 + paddedBytes // MWMS header and one package length
    const savedBytes = 84 + 8 + paddedBytes // MWST header and one id/length row
    if (moduleSize.resident > moduleImageBudget || stagedBytes > budget('Upload staging') || savedBytes > 1024)
      throw new Error('Panel Activity exceeds the private Syntakt loader budget.')
    console.log('Panel Activity: ' + moduleSize.resident + ' resident bytes, ' + probePackage.length + ' package bytes.')
  } else if (moduleProbe) {
    const obj = resolve(work, 'probe-module.o'), bin = resolve(work, 'probe-module.bin')
    run('as', ['-mcpu=54455', '-o', obj, resolve(source, ui ? 'main-hook-probe.s' : 'module-probe.s')])
    run('objcopy', ['-j', '.text', '-O', 'binary', obj, bin])
    const code = await readFile(bin), headerSize = ui ? 76 : 32, hookCount = ui ? events.length : 4
    const header = Buffer.alloc(headerSize + 4 * hookCount)
    header.write('MWRM')
    header.writeUInt16BE(ui ? 8 : 4, 4)
    header.writeUInt32BE(code.length, 8)
    header.writeUInt32BE(hookCount, 20)
    header.writeUInt32BE(Number.parseInt(sha(ui ? 'syntakt-main-hook-probe' : 'syntakt-persistence-probe').slice(0, 8), 16), 28)
    if (ui) {
      const symbols = new Map(run('nm', ['-P', obj]).trim().split(/\r?\n/).map(line => {
        const [name, , address] = line.split(/\s+/)
        return [name, Number.parseInt(address, 16)]
      }))
      for (const { index, event } of events) {
        const offset = symbols.get('mw_probe_' + event.slice(3))
        if (offset === undefined || !Number.isInteger(offset) || offset >= code.length) throw new Error('Missing probe hook ' + event)
        header.writeUInt32BE(offset, headerSize + 4 * index)
      }
    } else header.fill(0xff, 36)
    probePackage = Buffer.concat([header, code])
    await writeFile(packageFile, probePackage)
  }
  if (moduleProbe) {
    const literal = [...Buffer.from(sha(probePackage), 'hex')].join(',')
    await writeFile(resolve(work, 'module-probe-build.h'), '#define MW_PROBE_DIGEST {' + literal + '}\n')
    for (const file of ['module-board.c', 'module-midi.c', 'module-store.c', 'plusdrive.c', 'plusdrive-native.c',
      '../../runtime/loader/loader.c', '../../runtime/upload/upload.c', '../../runtime/upload/wire.c', '../../runtime/upload/sha256.c']) {
      const object = resolve(work, file.split('/').at(-1).replace(/\.c$/, '.o'))
      compile(file, object, moduleFlags)
      objects.push(object)
    }
  }
  const definitions = Object.entries(bindings).map(([symbol, address]) => '--defsym=' + symbol + '=' + address)
  const roots = ['mw_base_boot', ...base.sites.map(s => s.target), ...usbLink.sites.map(s => s.target),
    ...(ui ? mainHooks.sites.map(s => s.target) : [])]
  const gc = moduleProbe ? ['--gc-sections', ...roots.map(symbol => '--undefined=' + symbol)] : []
  run('ld', ['-r', '-T', script, ...definitions, ...gc, '-o', elf, ...objects])

  const compiled = await readFile(elf)
  // elemod uses its existing "core" slot for the sole object carrying .boot.
  const document = { id: 'core', version: variant.version, name: 'Modwerk Syntakt base', category: 'system',
    presentation: { summary: 'Resident RAM and stock sample streaming on Syntakt OS 1.42.' },
    author: { github: 'GSM1980' }, license: { spdx: 'GPL-3.0-or-later' }, compatibility: { requires: [], conflicts: [] } }
  const build = { weak: [], subscribe: [], contribute: [], collections: {}, copied: [], regions: [], claims: [], requires: [] }
  const target = { device: 'syntakt', os: base.release, syx_sha256: identity.syxSha256,
    section3_sha256: identity.mainSha256, section3_len: identity.mainLength }
  const core = elfToElemod(compiled, document, build, target)
  const checks = {}
  let moduleBaseSha256
  const verifyLinked = async linked => {
    if (moduleProbe) {
      const start = linked.layout.runLoad - Number(stockMap.mainLoad)
      const residentBytes = linked.layout.ddr[1] - linked.layout.ddr[0]
      moduleBaseSha256 = sha(linked.image.subarray(start, start + residentBytes))
    }
    if (usb) {
      const harness = moduleProbe
        ? [import.meta.dirname + (panel ? '/verify-syntakt-panel-activity.py' : ui ? '/verify-syntakt-main-hooks.py' : '/verify-syntakt-usb-modules.py'),
          packageFile, moduleBaseSha256, ...(ui ? [variant.label] : [])]
        : [import.meta.dirname + '/verify-syntakt-usb-identity.py']
      const regression = execFileSync(python, ['-B', ...harness],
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
    ...(probePackage ? { moduleBaseSha256, probePackageSha256: sha(probePackage), moduleProbeBuild: variant.label } : {}),
    ...(moduleSize ? { moduleSize } : {}),
  }
  await mkdir(args.out, { recursive: true })
  await writeFile(resolve(args.out, 'syntakt-' + release + '-base.syx'), syx)
  await writeFile(resolve(args.out, 'syntakt-base.json'), JSON.stringify(report, null, 2) + '\n')
  if (probePackage) await writeFile(resolve(args.out, panel ? 'panel-activity.mwrm' : 'syntakt-module-probe.mwrm'), probePackage)
  if (args.elemod) {
    const bytes = JSON.stringify(syntaktBasePackage(core)) + '\n'
    await writeFile(resolve(args.out, 'modwerk-base-syntakt-dev-' + sha(bytes).slice(0, 8) + '.elemod'), bytes)
  }
  console.log('Syntakt ' + release + ' base: ' + linked.layout.ddrSpare + ' bytes free in 64 KiB; ' +
    facts.inplaceGap + ' bytes of in-place depack margin; ' + writes.sites + ' guarded sites.')
} finally {
  rmSync(work, { recursive: true, force: true })
}
