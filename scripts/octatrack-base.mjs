// SPDX-License-Identifier: GPL-3.0-or-later
// The committed Octatrack base package (src/engine/assets/octatrack-base.elemod and its fills), rebuilt from source
// and your own OS 1.40C file, then proven two ways: it is the committed one (or, with --write, becomes it), and the
// browser's path (octatrack-base.ts, the kit in TypeScript)
// builds a .bin byte-identical to build_core.py's NOT_FLASH_CANDIDATE.bin, which passes check_flash_safety.py.
// With --out the browser-built .bin, its MAIN.raw and build_core.py's proofs.json and symbols.json are saved there,
// a new directory outside Git: what `npm run device -- boot DIR` and the emulator's run scripts read. Firmware and generated images never enter the checkout.
//
//   npm run octatrack:base -- --stock OCTATRACK_OS1.40C.bin [--upstream ELEKLOADER] [--write] [--out NEW-DIR]
//   npm run octatrack:base -- --stock OCTATRACK_OS1.40C.bin --step --out NEW-DIR   # the step base (octatrack-step-base.mjs)
//   npm run octatrack:base -- --stock OCTATRACK_OS1.40C.bin --step --write         # a new step base from these sources (STEP below)
// Private transport candidates may add --usb-midi and --usb-audio "USB AUDIO OUT TRACKS MAIN CUE". --site-events builds the
// base that owns sdk/machines/octatrack/events.json's sites and tables and dispatches them to subscribed packages;
// --table-owners also fills its table-owner storage from module-adapters/table-owners.json (the reviewed table owners).
// --cached-modules runs installed module code from the pool's cached alias (cache maintenance on install; part of the
// beta base: without it every instruction and load of a module goes to SDRAM). --sample-editor adds the AED SLICE editor service
// (sdk/machines/octatrack/SAMPLE_EDITOR.md) that ot_sample_editor_actions contributors such as Beat Slicer run on. --resident-stock-hooks --controllers adds the resident Sidechain, Output Matrix and Analog BD engines and admits their packages
// through committed trust rows (module-adapters/controller-policies.json). --resident-on-demand (with --resident-stock-hooks)
// keeps those engines out of the DSP cores until a package that needs one is installed, so the cores' effect arena is
// larger (docs/OCTATRACK_RESIDENT_ENGINES_ON_DEMAND.md). --stream-channel (with --resident-on-demand) gives an FX effect
// that asks for it blocks to and from its DSP code every frame (module-adapters/stream_channel.c). Every build also writes
// sdk/machines/octatrack/base-binding.json, which the base-bound packages link against (module_packages.py). The committed
// base is the beta base, and --write takes only --beta, which names every one of its flags (BETA below):
//   npm run octatrack:base -- --stock OS.bin --beta --write
// A change that moves the base's lease entries also changes Analog BD's package: recapture its reviewed recipe
// (module-adapters/machine-recipes.json) against the new base's symbols first (docs/OCTATRACK_BETA_TEST_PLAN.md, finding 17).
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { pythonCommand } from './python.mjs'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { sha } from '../src/engine/elektron/bytes.ts'
import * as formats from '../src/engine/elektron/firmware-formats.ts'
import { buildBase } from '../src/engine/elekloader/octatrack-base.ts'
import { applyVariantPatch } from '../src/engine/elekloader/base-variants.ts'
import { USB_AUDIO_LAYOUTS } from '../src/config/usb-audio.ts'
import { mirrorOctatrackModules } from './mirror-octatrack-modules.mjs'
import { datedReleases } from './base-releases.mjs'
import { keepSymbols } from '../src/dev/address-names.ts'

const { values: args } = parseArgs({ options: {
  stock: { type: 'string' }, upstream: { type: 'string', default: join(homedir(), '.cache/modwerk-upstream/elekloader') },
  write: { type: 'boolean', default: false }, out: { type: 'string' },
  'usb-input': { type: 'boolean', default: false }, 'stream-channel': { type: 'boolean', default: false }, 'packaged-usb-audio': { type: 'boolean', default: false }, 'usb-midi': { type: 'boolean', default: false }, 'usb-audio': { type: 'string' }, 'site-events': { type: 'boolean', default: false },
  'table-owners': { type: 'boolean', default: false },
  'resident-stock-hooks': { type: 'boolean', default: false }, 'resident-on-demand': { type: 'boolean', default: false },
  'saved-set-export': { type: 'boolean', default: false },
  controllers: { type: 'boolean', default: false }, 'usb-audio-variants': { type: 'boolean', default: false },
  'cached-modules': { type: 'boolean', default: false },
  'module-sets': { type: 'boolean', default: false }, 'sample-editor': { type: 'boolean', default: false }, 'part-menu': { type: 'boolean', default: false },
  'module-ui-roots': { type: 'boolean', default: false },
  beta: { type: 'boolean', default: false }, step: { type: 'boolean', default: false },
} })
if (!args.stock) throw new Error('Usage: npm run octatrack:base -- --stock OCTATRACK_OS1.40C.bin [--beta] [--upstream ELEKLOADER] [--write] [--out NEW-DIR] | --step --out NEW-DIR | --step --write')
// --step: the step base's build folder (octatrack-step-base.mjs), for a unit whose base stages less than this one needs.
if (args.step && !args.write) {
  const own = Object.keys(args).filter(flag => !['stock', 'upstream', 'out', 'step'].includes(flag) && args[flag])
  if (!args.out || own.length) throw new Error('--step takes only --stock and --out NEW-DIR' + (own.length ? ', not ' + own.map(flag => '--' + flag).join(', ') : '') + '.')
  const { writeStepBase } = await import('./octatrack-step-base.mjs')
  const built = await writeStepBase(args.stock, resolve(args.out))
  console.log(`step base ${built.base}: .bin ${built.sha256} (${built.bin.length} bytes)\nsaved ${resolve(args.out)}: NOT_FLASH_CANDIDATE.bin, MAIN.raw, proofs.json`)
  process.exit(0)
}
// The beta base's flags. A regeneration that spelled them out by hand dropped --cached-modules once (20 October 2026),
// and every base after it ran module code uncached: so --write takes only these, through --beta.
const BETA = { 'usb-input': true, 'usb-midi': true, 'packaged-usb-audio': true, 'site-events': true, 'table-owners': true,
  'resident-stock-hooks': true, 'resident-on-demand': true, controllers: true, 'module-sets': true,
  'cached-modules': true, 'sample-editor': true, 'module-ui-roots': true, 'part-menu': true, 'stream-channel': true }
// The step base's flags: the beta base without the services a base update never uses (the resident engines with the
// USB input and stream channel built on them, the sample editor), so it fits the 1.25 MiB stage of the bases before
// 13 November 2026 (octatrack-step-base.mjs OLD_STAGE_BYTES) and carries this base's own stage, update and slots.
const STEP = { ...BETA, 'usb-input': false, 'stream-channel': false, 'resident-stock-hooks': false, 'resident-on-demand': false,
  controllers: false, 'sample-editor': false }
if (args.step) {
  const own = Object.keys(args).filter(flag => !['stock', 'upstream', 'write', 'step'].includes(flag) && args[flag])
  if (own.length) throw new Error('--step --write builds the step base\'s own flags; leave out ' + own.map(flag => '--' + flag).join(', ') + '.')
  Object.assign(args, STEP)
} else if (args.beta) {
  const own = Object.keys(args).filter(flag => !['stock', 'upstream', 'write', 'out', 'beta'].includes(flag) && process.argv.some(arg => arg === '--' + flag || arg.startsWith('--' + flag + '=')))
  if (own.length) throw new Error('--beta is every flag of the beta base; leave out ' + own.map(flag => '--' + flag).join(', ') + '.')
  Object.assign(args, BETA)
} else if (args.write) throw new Error('--write commits the beta base: build it with --beta, not flags of your own.')
const root = resolve(import.meta.dirname, '..'), here = join(root, 'sdk/machines/octatrack/elekloader')
// octabam's tools read the untracked mirror of sdk/octatrack/modules; make it current first.
mirrorOctatrackModules(root)
const adapters = join(root, 'sdk/machines/octatrack/module-adapters')
const committed = { package: join(root, 'src/engine/assets/octatrack-base.elemod'), fills: join(root, 'src/engine/assets/octatrack-base-fills.json'),
  sources: join(root, 'src/engine/assets/octatrack-base-sources.json'), binding: join(root, 'sdk/machines/octatrack/base-binding.json'),
  variants: join(root, 'src/engine/assets/octatrack-base-variants.json'), versions: join(root, 'sdk/machines/octatrack/base-versions.json'),
  releases: join(root, 'sdk/machines/octatrack/base-releases.json'),
  policies: join(adapters, 'controller-policies.json') }
const asm = process.env.ELEKLOADER_DSP_ASM ?? join(homedir(), '.cache/modwerk-upstream/octabam/vendor/dsp56300/build/source/dsp_host/dsp_asm')
const python = (script, ...rest) => execFileSync(pythonCommand(), ['-B', script.includes('/') ? script : join(here, script), ...rest], { stdio: 'inherit', env: { ...process.env, ELEKLOADER_DSP_ASM: asm } })
const same = (fresh, path) => {
  if (args.write) writeFileSync(path, fresh)
  else assert(existsSync(path) && fresh.equals(readFileSync(path)), path + ' is not what this source builds: run with --write and commit it.')
}

if (args['resident-on-demand'] && !args['resident-stock-hooks']) throw new Error('--resident-on-demand needs --resident-stock-hooks.')
if (args['resident-stock-hooks'] && !args['resident-on-demand']) throw new Error('--resident-stock-hooks needs --resident-on-demand: Analog BD’s engine is its package’s.')
const work = mkdtempSync(join(tmpdir(), 'modwerk-base-')), core = join(work, 'core')
process.on('exit', () => rmSync(work, { recursive: true, force: true })) // ~60 MB of firmware build per run; --out keeps what a person needs
const buildLayout = (layout, output, ...rest) => python('build_core.py', '--stock', args.stock, '--upstream', args.upstream, '--output', output, '--dsp-loader',
  ...(args['usb-input'] ? ['--usb-input'] : []), ...(args['usb-midi'] ? ['--usb-midi'] : []), ...(args['packaged-usb-audio'] ? ['--packaged-usb-audio'] : []), ...(layout ? ['--usb-audio', layout] : []),
  ...(args['site-events'] ? ['--site-events'] : []), ...(args['cached-modules'] ? ['--cached-modules'] : []),
  ...(args['table-owners'] ? ['--table-owners', join(adapters, 'table-owners.json')] : []),
  ...(args['resident-stock-hooks'] ? ['--resident-stock-hooks'] : []), ...(args['resident-on-demand'] ? ['--resident-on-demand'] : []),
  ...(args['stream-channel'] ? ['--stream-channel'] : []),
  ...(args['saved-set-export'] ? ['--saved-set-export'] : []), ...(args['module-sets'] ? ['--module-sets'] : []),
  ...(args['sample-editor'] ? ['--sample-editor'] : []), ...(args['part-menu'] ? ['--part-menu'] : []), ...(args['module-ui-roots'] ? ['--module-ui-roots'] : []), ...rest)
const build = (output, ...rest) => buildLayout(args['usb-audio'], output, ...rest)
const defaultLayout = USB_AUDIO_LAYOUTS.find(layout => layout.key === args['usb-audio'])?.id
if (args['usb-audio-variants'] && (!args['usb-midi'] || !defaultLayout)) throw new Error('--usb-audio-variants needs --usb-midi and a --usb-audio layout, the default variant.')
if (args.controllers) {
  // Sidechain, Output Matrix and Analog BD call the base's lease entries by address, and the base admits them by their
  // hashes: build it with empty trust rows, encode the packages against that link (base_bound.py rows), then build it
  // again with their rows. build_core.py refuses the second build if any symbol moved (--controller-layout), so the
  // packages hold for the final base.
  if (!args['resident-stock-hooks']) throw new Error('--controllers needs --resident-stock-hooks.')
  const empty = join(work, 'empty'), encoded = join(work, 'controllers')
  build(empty)
  python(join(adapters, 'base_bound.py'), 'rows', '--base-symbols', join(empty, 'symbols.json'), '--upstream', args.upstream, '--out', encoded)
  same(readFileSync(join(encoded, 'controller-policies.json')), committed.policies)
  build(core, '--controller-policies', committed.policies, '--controller-layout', join(empty, 'symbols.json'))
} else build(core)
if (args.step) {
  python('check_flash_safety.py', '--stock', args.stock, '--build', core, '--upstream', args.upstream)
  const { writeStepAssets } = await import('./octatrack-step-base.mjs')
  const built = await writeStepAssets(args.stock, core)
  console.log(`step base ${built.base} (MAIN ${built.main} bytes): wrote its package, fills and variants. Pins for base-step.ts:\n` + JSON.stringify(built.pins, null, 2))
  process.exit(0)
}
for (const [key, file] of [['package', 'base.elemod'], ['fills', 'base-fills.json'], ['sources', 'base-sources.json']])
  same(readFileSync(join(core, file)), committed[key])
// What the base-bound packages link against (module-adapters/base_bound.py): its identity, arena, pool and lease entries.
const bind = (dir, out) => {
  python(join(adapters, 'base_bound.py'), 'bind', dir, ...(args.controllers ? ['--policies', committed.policies] : []), '-o', out)
  return JSON.parse(readFileSync(out, 'utf8'))
}
const binding = bind(core, join(work, 'binding.json'))

const stock = new Uint8Array(readFileSync(args.stock))
const browser = await buildBase(stock, readFileSync(committed.package, 'utf8'), JSON.parse(readFileSync(committed.fills, 'utf8')))
const native = new Uint8Array(readFileSync(join(core, 'NOT_FLASH_CANDIDATE.bin')))
assert.equal(browser.sha256, sha(native), 'The browser-built .bin differs from build_core.py\'s.')
python('check_flash_safety.py', '--stock', args.stock, '--build', core, '--upstream', args.upstream)

// Every other USB Audio layout, and USB MIDI alone: the same base with another USB block (build_core.py usb_reserve).
// Each must take the very same controller packages and link everything else where the default does, patch no stock
// site the default leaves alone (stock copies are checked against the default's sites), and build in the browser
// from the default package and its patch exactly as build_core.py builds it.
if (args['usb-audio-variants']) {
  const defaultText = readFileSync(join(core, 'base.elemod'), 'utf8'), defaultSites = new Set(JSON.parse(defaultText).sites.map(site => site.addr + '+' + site.len))
  const variants = [], identities = { [defaultLayout]: binding.identity }
  for (const layout of [...USB_AUDIO_LAYOUTS.map(item => item.id), 'off'].filter(id => id !== defaultLayout)) {
    const key = USB_AUDIO_LAYOUTS.find(item => item.id === layout)?.key, dir = join(work, 'variant-' + layout)
    if (args.controllers) {
      buildLayout(key, dir + '-empty')
      python(join(adapters, 'base_bound.py'), 'rows', '--base-symbols', join(dir + '-empty', 'symbols.json'), '--upstream', args.upstream, '--out', dir + '-encoded')
      assert(readFileSync(join(dir + '-encoded', 'controller-policies.json')).equals(readFileSync(committed.policies)), layout + ': the controller packages differ on this layout.')
      buildLayout(key, dir, '--controller-policies', committed.policies, '--controller-layout', join(dir + '-empty', 'symbols.json'))
    } else buildLayout(key, dir)
    const own = bind(dir, dir + '-binding.json')
    assert.deepEqual({ ...own, identity: '' }, { ...binding, identity: '' }, layout + ': the base-bound packages would link differently on this layout.')
    const text = readFileSync(join(dir, 'base.elemod'), 'utf8'), extra = JSON.parse(text).sites.filter(site => !defaultSites.has(site.addr + '+' + site.len))
    assert.equal(extra.length, 0, layout + ': patches stock sites the default layout leaves alone: ' + extra.map(site => site.addr).join(', '))
    const patch = JSON.parse(execFileSync(pythonCommand(), ['-B', join(root, 'scripts/octatrack-base-variant-patch.py'), join(core, 'base.elemod'), join(dir, 'base.elemod')], { maxBuffer: 1 << 28 }).toString())
    const fills = JSON.parse(readFileSync(join(dir, 'base-fills.json'), 'utf8'))
    const built = await buildBase(stock, applyVariantPatch(defaultText, patch, sha(Buffer.from(text))), fills)
    assert.equal(built.sha256, sha(readFileSync(join(dir, 'NOT_FLASH_CANDIDATE.bin'))), layout + ': the browser-built .bin differs from build_core.py\'s.')
    assert.equal(built.base, own.identity, layout + ': the browser build reports another identity.')
    python('check_flash_safety.py', '--stock', args.stock, '--build', dir, '--upstream', args.upstream)
    variants.push({ layout, identity: own.identity, packageSha256: sha(Buffer.from(text)), patch, fills })
    identities[layout] = own.identity
    console.log(layout + ': ' + own.identity + ', patch ' + JSON.stringify(patch).length + ' bytes, browser .bin ' + built.sha256)
  }
  binding.variants = identities
  same(Buffer.from(JSON.stringify({ schema: 1, packageSha256: sha(Buffer.from(defaultText)), variants }) + '\n'), committed.variants)
}
if (args['packaged-usb-audio']) {
  binding.variants = { off: binding.identity }
  same(Buffer.from(JSON.stringify({ schema: 1, packageSha256: sha(readFileSync(committed.package)), variants: [] }) + '\n'), committed.variants)
}
same(Buffer.from(JSON.stringify(binding, null, 1) + '\n'), committed.binding)
// The base's version, for people (elekloader/base-version.json, built into the base): base-versions.json keeps every
// published version's identities, one per layout, so the site can name the base a unit reports. A version that main
// already has names that base for good: a base with other contents takes the next number.
const number = JSON.parse(readFileSync(join(here, 'base-version.json'), 'utf8'))
const version = number.major + '.' + number.minor + (number.patch ? '.' + number.patch : '') // the patch only when not 0: 0.7, 0.7.1
const identities = [...new Set([binding.identity, ...Object.values(binding.variants ?? {})])]
const read = text => JSON.parse(text).bases
let published = []
try { published = read(execFileSync('git', ['-C', root, 'show', 'origin/main:sdk/machines/octatrack/base-versions.json'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString()) } catch { /* main has no versions yet, or no Git here */ }
const taken = published.find(base => base.version === version)
if (taken && JSON.stringify(taken.identities) !== JSON.stringify(identities))
  throw new Error(`Base ${version} is already published with other contents. Raise sdk/machines/octatrack/elekloader/base-version.json, then build again.`)
const earlier = existsSync(committed.versions) ? read(readFileSync(committed.versions, 'utf8')).filter(base => base.version !== version) : []
same(Buffer.from(JSON.stringify({ schema: 1, bases: [...earlier, { version, identities }] }, null, 1) + '\n'), committed.versions)
// A version main lacks gets the build's UTC day in base-releases.json (the admin Stability charts' release markers); the
// owner corrects it to the merge day if the base ships later (scripts/base-releases.mjs).
same(Buffer.from(datedReleases(readFileSync(committed.releases, 'utf8'), version, Boolean(taken), new Date().toISOString().slice(0, 10))), committed.releases)
console.log('base ' + version + ': ' + binding.identity)
console.log('package ' + sha(readFileSync(committed.package)) + ', fills ' + sha(readFileSync(committed.fills)))
console.log('browser .bin = build_core.py .bin: ' + browser.sha256 + ' (' + browser.bin.length + ' bytes)')
if (args.out) {
  let tracked = true
  try { execFileSync('git', ['-C', dirname(resolve(args.out)), 'rev-parse', '--show-toplevel'], { stdio: 'pipe' }) } catch { tracked = false }
  if (tracked) throw new Error('Save firmware outside every Git checkout.')
  mkdirSync(args.out)  // new, so nothing is overwritten
  const [, device] = await formats.load(stock)
  writeFileSync(join(args.out, 'NOT_FLASH_CANDIDATE.bin'), browser.bin)
  writeFileSync(join(args.out, 'MAIN.raw'), formats.mainImage(formats.parse(browser.bin, device), device))
  for (const name of ['proofs.json', 'symbols.json']) copyFileSync(join(core, name), join(args.out, name))
  if (args['usb-input']) python(join(adapters, 'usb_audio_package.py'), '--usb-input', '--release',
    '--stock', args.stock, '--upstream', args.upstream, '-o', join(args.out, 'usb-audio-input.mwrm'))
  try { keepSymbols(args.out) } catch { /* a crash record from this base then prints without names */ } // src/dev/address-names.ts
  console.log('saved ' + resolve(args.out) + ': NOT_FLASH_CANDIDATE.bin, MAIN.raw, proofs.json, symbols.json')
}
