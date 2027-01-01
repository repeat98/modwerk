// The test procedure every change to a module or a base goes through (docs/TEST_PROCEDURE.md), as one command. It runs the
// fixed steps in order, each with the tool that already does it, and stops at the first failure. Without a unit session the
// unit steps are recorded as not run, with the command each would have run. It writes the record for the named build: the
// source revision and the package's SHA-256, each step's result and log, an empty edge-case table and what is left for the
// developer. Nothing is kept, flashed or power-cycled: those stay the developer's (docs/OCTATRACK_DRIVING.md).
//
//   npm run test:procedure -- <module id> [--package FILE.mwrm | --published]   # a module: built from source unless given
//   npm run test:procedure -- --base [--package FILE.elemod]                     # a base, with the large set of every package
//   npm run test:procedure -- --base analog-rytm-mkii | <machine>:<module id>    # every machine runs the same steps: its own tool
//                                                       # where it has one (MACHINE_STEPS), else the step is recorded not run, with why
//   npm run test:procedure -- … --stock STOCK.syx --elemod BASE.elemod --label XX01   # an elemod machine: link the test image (read
//                                                       # where it lies, never copied), or name one with --package IMAGE.syx
//   npm run test:procedure -- … --link --cases DIR --emu DTBOOT   # the Rytm: drive the unit over its development link (a RAM boot
//                                                       # restarts it: with its owner's OK), its rytm_test.py cases, rytm-emu
//   npm run test:procedure -- … --plan                  # the steps and their commands, nothing run
//   npm run test:procedure -- … --share SOCKET          # the unit session (npm run device -- serve --share SOCKET); default
//                                                       # MODWERK_SHARE_SOCKET or /tmp/modwerk-share.sock. Without one: no unit steps
//   npm run test:procedure -- … --no-unit               # leave the unit alone even when a session is shared
//   npm run test:procedure -- … --emulator OT_EMU --twin DIR   # step 5 by default: its own ot_emu session on a development twin
//                                                       # (MODWERK_OT_EMU, MODWERK_OT_TWIN), steps 6, 7 and 10's cases run there
//                                                       # first; without both it says what is missing. --no-emulator leaves it out
//   npm run test:procedure -- … --emulator-socket SOCK  # step 5 as one test on an ot_emu USB bench (--usb-host) you started
//   npm run test:procedure -- … --target emulator --share SOCK --dev-socket SOCK   # steps 6 to 10 against an emulator session
//                                                       # (npm run device -- serve --emulator): the same cases, never hardware evidence
//   npm run test:procedure -- … --out DIR --soak-seconds 120 --scene "A01, Part 1, stopped"
//   npm run test:procedure -- … --price-base "base 0.8.1, MKII"   # step 9 also writes the CPU price and the instance curve
//                                                       # into the module's folder, a draft's too (device:price --write)
//   npm run test:procedure -- … --soak-programs 32-35 --soak-pc-channel 11 [--soak-auto-channel 11]   # the soak's program
//                                                       # changes and channels, as the project receives them (octatrack-soak.mjs)
//
// With the unit queue (`npm run unit`, when the repository has it) the unit steps run as one turn of it, so no other session
// takes the unit between reading it and checking it was put back. With a unit session, the preflight
// (scripts/octatrack-preflight.py) reads the unit before step 1 and again as the turn starts: a release base, a changed Part,
// a busy pick pattern or a dead MIDI bridge then fails step 6 in seconds, with the fix, before anything is installed.
import { spawn, execFileSync } from 'node:child_process'
import { pythonCommand } from './python.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { emulatorArgs, sessionEnv, sessionSockets, startSession } from './octatrack-emulator/session.mjs'
import { bankPrograms } from './octatrack-part-state.mjs'
import { hasInstances } from './octatrack-price.mjs'
import { dt2RuntimePin } from './digitakt-ii-runtime-pin.mjs'
import { moduleNativeSourceSha256 } from './module-qualification.mjs'

export const ROOT = resolve(import.meta.dirname, '..')

/* The session's answer while the unit is off USB (usb-bench.mjs). */
const UNIT_AWAY = /the unit (?:is|went) away/
/* Commands that only read the unit: the status, the inventory and the Part reading. */
const reads = argv => argv.some(a => /octatrack-part-state\.mjs$/.test(a)) && argv.includes('read') ||
  argv.some(a => /device\.mjs$/.test(a)) && (argv.includes('status') || argv.includes('inventory'))

// The soak's program changes and MIDI channels: its own defaults (programs 0-3, bank A, on channel 1) unless the
// project receives them elsewhere, as a project with PROG CH RECEIVE on CH AUTO does (docs/OCTATRACK_DRIVING.md).
const SOAK_OPTIONS = [['programs', 'programs', 'soak-programs'], ['pcChannel', 'pc-channel', 'soak-pc-channel'], ['autoChannel', 'auto-channel', 'soak-auto-channel']]
const soakOptions = ctx => SOAK_OPTIONS.flatMap(([key, flag]) => ctx.soak?.[key] ? ['--' + flag, String(ctx.soak[key])] : [])
const soakFlags = ctx => SOAK_OPTIONS.flatMap(([key, , flag]) => ctx.soak?.[key] ? ['--' + flag, String(ctx.soak[key])] : [])
const SOAK_TOOL = 'scripts/octatrack-soak.mjs', SCAN_TOOL = 'scripts/cycle-scan.mjs', PREFLIGHT_TOOL = 'scripts/octatrack-preflight.py'
const SOAK_MIDI = process.env.MODWERK_SOAK_MIDI ?? '127.0.0.1:50124' // the MIDI bridge the soak sends through (its default --midi)
const NOT_READY = 'stopped: the preflight found the unit not ready (step 6)'
// The Part the run starts on: step 6 reads it (and SAVEs a clean one once, so RELOAD works after a RAM boot), the soak's end
// and step 10 put the bank, pattern and Part back and RELOAD a Part that was clean at the start (docs/TEST_PROCEDURE.md).
const PART_TOOL = 'scripts/octatrack-part-state.mjs', NOT_PUT_BACK = /^not (?:put back|read): .*$/m
const SOAK_WHY = /^(?:not (?:put back|read)|no program change landed): .*$/m // the soak's own reason, or the Part tool's
const partFile = ctx => join(ctx.out, 'part-start.json')
const partRead = ctx => node(PART_TOOL, 'read', '--socket', ctx.share, '--out', partFile(ctx), ...(ctx.soak?.programs ? ['--programs', String(ctx.soak.programs)] : []))
const partRestore = ctx => node(PART_TOOL, 'restore', '--socket', ctx.share, '--start', partFile(ctx))
/** The soak's program changes: those given, else patterns 1 to 4 of the bank the run started on, never the owner's bank A.
 * A program change reaches banks A to H only: the preflight (--soak-bank) stops a run that starts on banks I to P at step 6. */
const soakPrograms = ctx => !ctx.soak?.programs && ctx.partStart ? ['--programs', bankPrograms(ctx.partStart.bank)] : []
/** The part tool's JSON line ({"part": …}) in a step's output. */
const partReading = text => { for (const line of (text ?? '').trim().split('\n').reverse()) { try { const part = JSON.parse(line).part; if (part) return part } catch { /* not this line */ } } return undefined }
const REFUSED = /^refused: .*$/m // retain explicit loader refusals in large-set reports
const CURVE_TRACKS = 'T1,T3,T6,T7' // empty tracks of the test bank (docs/MODULE_PERFORMANCE.md)
/** An explicit module curve scope; the normal four-track procedure stays the default. */
export function priceTracks(value = CURVE_TRACKS) {
  const tracks = value.split(',').map(track => track.trim().toUpperCase())
  if (!tracks.length || tracks.some(track => !/^T[1-8]$/.test(track)) || new Set(tracks).size !== tracks.length)
    throw new Error('--price-tracks takes distinct T1-T8 tracks, separated by commas')
  return tracks.join(',')
}

const DEFAULT_SCENE = 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)'

/** What the developer, the submitter, judges at their own unit after the agent's steps passed on this build (modwerk-test-on-unit,
 * stage 2). The reviewer reads the record and never has to repeat it (docs/TEST_PROCEDURE.md#who-runs-it). */
export const DEVELOPER = {
  module: ['how it sounds and plays, and timing by ear', 'MIDI, scenes and recording with it', 'it beside the other modules installed on their unit',
    'two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)',
    'Part reload, project save and reload, and a power cycle with it saved: what survives (the install and the power cycle are theirs)'],
  base: ['playback across Part and pattern changes with their own set, by ear', 'install the set and check that it returns after a power cycle',
    'their modules on the base after the RAM boot back to the flashed base', 'anything the change names that only a person hears or sees'],
}
/** What the agent does by hand on the unit inside a test, which no script covers yet (modwerk-test-on-unit, stage 1). */
export const BY_HAND = {
  module: ['every control and screen by the README\'s button steps, a png: screenshot of each, compared with the README and its UI claims',
    'MAIN and CUE recorded over USB (rec) with a sustained sound on a track that plays a sample, checked for dropouts (runs of exact zeros, a block played twice)'],
  base: ['RAM boot the candidate\'s development build and back to the starting base, and check the starting modules came back (nothing is kept; a flash or a power cycle is always the unit owner\'s)',
    'USB captures of MAIN with the large set installed, across Part switches and pattern changes, checked for dropouts'],
}

// Scope the manual release work. The runner still reports every unobserved hardware step as not run.
const dt2 = ctx => ctx.machine === 'digitakt-ii'
const dt2Base = ctx => dt2(ctx) && ctx.kind === 'base'
const dt2Checks = 'sdk/machines/digitakt-ii/RELEASE_TESTS.md'
const byHand = ctx => dt2Base(ctx) ? [
  'Compare the candidate with the published base using scripts/digitakt-ii-test-plan.mjs. Review the controller diff and record the scope using ' + dt2Checks + '',
  'Check the exact controller and saved modules over USB. Measure playback load and compare the restored set.',
] : dt2(ctx) ? [
  'Check the module on the intended track, including its controls, recall, simultaneous instances and other active modules.',
  'Record the output and check for clicks and dropouts. The USB monitor measures load, not audio or playback.',
] : BY_HAND[ctx.kind]
const developerItems = ctx => dt2Base(ctx) ? [
  'Follow ' + dt2Checks + '. Use the full plan unless the comparison and review support focused testing',
  'Check each changed control, both cold starts, recovery, project recall, USB and Overbridge. Record the playback run and DSP peak.',
] : dt2(ctx) ? [
  'Follow ' + dt2Checks + '. First releases and changes to sound processing require the full plan.',
  'Listen under load, test USB and Overbridge, save and reload a scratch project, check Undo and verify a cold restart.',
] : DEVELOPER[ctx.kind]

/** The fixed steps, in order. `unit` steps need the shared session; `hand` steps are never automated. */
export const STEPS = [
  { id: 'software', title: 'Software checks', applies: 'both' },
  { id: 'compat', title: 'Beside every other module', applies: 'both' },
  { id: 'build', title: 'Name the build', applies: 'both' },
  { id: 'cost-model', title: 'DSP cost model', applies: 'both' },
  { id: 'emulator', title: 'Emulator rehearsal', applies: 'both' },
  { id: 'unit-read', title: 'Read the unit', applies: 'both', unit: true },
  { id: 'unit-pass', title: 'Scripted unit pass', baseTitle: 'Large set and recovery', applies: 'both', unit: true },
  { id: 'soak', title: 'Soak', applies: 'both', unit: true },
  { id: 'cost-unit', title: 'Cost on the unit', applies: 'both', unit: true },
  { id: 'restore', title: 'Put back', applies: 'both', unit: true, always: true }, // also after a later unit step failed
  { id: 'by-hand', title: 'Agent by hand', applies: 'both', hand: true },
  { id: 'developer', title: 'Submitter\'s own stage', applies: 'both', hand: true },
]

export const titleOf = (step, ctx) => dt2(ctx) && DT2_TITLES[step.id] || (ctx.kind === 'base' && step.baseTitle) || step.title
const q = arg => /^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`
export const shown = argv => argv.map(q).join(' ')
const npmRun = (script, ...args) => ['npm', 'run', script, ...(args.length ? ['--', ...args] : [])]
const node = (...args) => ['node', ...args]

/** Where the build step writes a package built from source. */
export const builtPackage = ctx => join(ctx.out, (ctx.id ?? 'base') + (other(ctx) ? '.syx' : ctx.kind === 'module' ? '.mwrm' : '.elemod'))
const other = ctx => !!ctx.machine && ctx.machine !== 'octatrack'
/** The layer of the test pyramid a step stands on (docs/TEST_PROCEDURE.md): a claim is proven on the lowest layer that can prove it. */
export const LAYER = { software: 'host', compat: 'contract', build: 'host', 'cost-model': 'contract', emulator: 'emulator', 'unit-read': 'target',
  'unit-pass': 'target', soak: 'target', 'cost-unit': 'unit', restore: 'target', 'by-hand': 'target', developer: 'unit' }
const EMULATOR_FIGURES = 'the emulator\'s load figures are not the unit\'s (DMA is instant, no DSP timing): docs/OCTATRACK_HARDWARE_TRAPS.md#the-emulator-and-the-tools'

/** Step 5's own emulator session: the adapted ot_emu and a development twin (its build folder or MAIN.raw), from the arguments
 * or the environment, or what is missing and how to get it. Both stay on the developer's computer, never in Git. */
export function rehearsal(values, env, exists = existsSync, read = path => readFileSync(path, 'utf8')) {
  if (values['no-emulator']) return { missing: 'left out with --no-emulator' }
  const emulator = values.emulator ?? env.MODWERK_OT_EMU, twin = values.twin ?? env.MODWERK_OT_TWIN
  const image = twin && (twin.endsWith('.raw') ? resolve(twin) : join(resolve(twin), 'MAIN.raw'))
  const gaps = [
    !emulator ? 'no adapted ot_emu: build it once (scripts/octatrack-emulator/README.md) and set MODWERK_OT_EMU to it, or pass --emulator OT_EMU'
      : !exists(resolve(emulator)) ? `no ot_emu at ${emulator} (MODWERK_OT_EMU or --emulator)` : null,
    !twin ? 'no development twin: build one outside Git (docs/OCTATRACK_DRIVING.md, the first paragraph) and set MODWERK_OT_TWIN to its folder, or pass --twin DIR'
      : !exists(image) ? `no MAIN.raw at ${image} (MODWERK_OT_TWIN or --twin names a development twin's build folder)` : null,
  ].filter(Boolean)
  if (gaps.length) return { missing: gaps.join('; ') }
  const { identity, channel } = twinProofs(dirname(image), read) // a bare MAIN.raw has neither
  return { emulator: resolve(emulator), image, identity: identity?.slice(0, 16), channel }
}
/** Whether a .mwrm carries DSP code (its header's DSP length, as octatrack-qualify.py reads it): ot_emu then needs --dsp. */
export const packageRunsDsp = bytes => bytes.length >= 36 && bytes.readUInt32BE(32) > 0

/** A twin's identity and whether it has the stream channel: build_core.py --stream-channel lists the channel's source in
 * the proofs.json it writes beside MAIN.raw. Empty when unread. */
export function twinProofs(dir, read = path => readFileSync(path, 'utf8')) {
  try {
    const proofs = JSON.parse(read(join(dir, 'proofs.json')))
    return { identity: proofs.configurationHash, channel: 'sdk/machines/octatrack/module-adapters/stream_channel.c' in (proofs.sources ?? {}) }
  } catch { return {} }
}
/** The folder `npm run device -- boot DIR` last RAM-booted (device.mjs LAST_BOOT). */
const LAST_BOOT = join(homedir(), '.cache/modwerk-octatrack/last-boot')
/** Header bytes by package ABI, before the hook words (src/engine/elekloader/module-set.ts HEADERS). */
const MWRM_HEADER = { 6: 68, 7: 72, 8: 76, 9: 80, 10: 80 }
const DSP_EFFECTS = JSON.parse(readFileSync(join(ROOT, 'sdk/machines/octatrack/site-events.json'), 'utf8')).events.find(e => e.event === 'ot_dsp_effects').index
/** Whether a .mwrm asks for the stream: its ot_dsp_effects hook word points at its struct modwerk_dsp_effect, whose
 * stream_in and stream_out are bytes 16 and 18 (events.json). */
export function packageStreams(bytes) {
  const header = bytes.length >= 32 && bytes.toString('latin1', 0, 4) === 'MWRM' && MWRM_HEADER[bytes.readUInt16BE(4)], hooks = header && bytes.readUInt32BE(20)
  if (!header || hooks <= DSP_EFFECTS || bytes.readUInt32BE(header + 4 * DSP_EFFECTS) === 0xffffffff) return false
  const at = header + 4 * hooks + (bytes.readUInt32BE(header + 4 * DSP_EFFECTS) & 0xffffff)
  return at + 20 <= bytes.length && (bytes.readUInt16BE(at + 16) || bytes.readUInt16BE(at + 18)) > 0
}
/** A stream module on a base without the channel: the base refuses every pick without a word (Scat Johnson, 7 December 2026). */
export const NO_STREAM = 'this module streams, but the base under test was built without the stream channel, so it refuses every pick: ' +
  'rebuild the twin with build_core.py --stream-channel'

const RYTM = 'sdk/machines/analog-rytm-mkii/tools/'
const py = (...args) => ['python3', '-B', ...args]
const rytmGap = (ctx, image) => !image ? 'no test image: step 3 named none' : !ctx.cases?.length ? `no cases: write them in ${RYTM}cases/${ctx.id}/ (TEST_RUNNER.md) or pass --cases DIR` : null
/** Another machine's own tool for a step, where it has one (docs/TEST_PROCEDURE.md#every-machine). A step a machine has no entry for
 * is recorded not run, with what is missing (GAP), so the record shows what the machine still lacks. */
export const MACHINE_STEPS = {
  'digitakt-ii': Object.fromEntries(STEPS.filter(s => s.unit || s.id === 'emulator').map(step => [step.id,
    (ctx, image) => image ? dt2Plan(step.id, ctx, image)
      : { skip: dt2Base(ctx) ? 'Name the installed Digitakt II image first. See ' + dt2Checks : (GAP[step.id] ?? GAP.unit)('Digitakt II') }])),
  'analog-rytm-mkii': {
    emulator: (ctx, image) => rytmGap(ctx, image) ? { skip: rytmGap(ctx, image) } : !ctx.emu ? { skip: 'no rytm-emu: --emu DTBOOT or RYTM_EMU (npm run upstream:tools, then cargo build --release in its checkout)' }
      : { commands: [py(RYTM + 'rytm_test.py', 'emu', image, ...ctx.cases, '--emu', ctx.emu, '--out', join(ctx.out, 'emulator'))], emulator: true },
    'unit-read': () => ({ commands: [py(RYTM + 'rytm_link.py', 'ident')] }),
    // The RAM boot writes nothing to the flash; the image runs until the unit owner's power cycle brings the flashed base back.
    'unit-pass': (ctx, image) => rytmGap(ctx, image) ? { skip: rytmGap(ctx, image) } : { commands: [py(RYTM + 'rytm_link.py', 'ramboot', image, '--label', ctx.label ?? 'TEST'),
      py(RYTM + 'rytm_test.py', 'unit', ...ctx.cases, '--label', ctx.startInventory?.label ?? '<the flashed label step 6 reads>', '--image', image, '--allow-state-change', '--out', join(ctx.out, 'unit'))] },
    'cost-unit': () => ({ skip: 'no price on the unit for the Rytm yet: read the audio load (core_audio_load, the base\'s CPU reading) with and without the change by hand, and record both' }),
    restore: () => ({ commands: [py(RYTM + 'rytm_link.py', 'ident')], compare: 'unit-read' }),
  },
}
const GAP = {
  compat: name => `modules:compat compares the Octatrack's modules only; ${name} has no gate beside every other module yet: its link refuses two modules on one site, so link the image beside the modules it must work with`,
  'cost-model': () => 'the DSP cycle scan models the Octatrack\'s DSP only',
  emulator: name => `${name} has no scripted emulator rehearsal yet`,
  unit: name => `${name} has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands)`,
  soak: name => `no soak for ${name} yet (scripts/octatrack-soak.mjs drives the Octatrack)`,
  'cost-unit': name => `no price on the unit for ${name} yet (device:price reads the Octatrack's frame interrupt)`,
}

const DT2_TITLES = { 'unit-read': 'Read controller and saved modules', 'unit-pass': 'Check live build and audio counters',
  soak: 'Monitor CPU and DSP windows', 'cost-unit': 'DSP headroom since boot', restore: 'Verify starting inventory' }

function dt2Plan(step, ctx, image) {
  const cases = ctx.cases?.length ? ['--cases', ctx.cases[0]] : []
  const args = ['--package', image, '--sha256', ctx.build.package?.sha256 ?? ctx.unitDigest ?? '<step 3 SHA-256>', ...cases]
  if (step === 'emulator') {
    if (ctx.noEmulator) return { skip: 'left out with --no-emulator' }
    if (!ctx.emu || !ctx.stock || !image.endsWith('.syx'))
      return { skip: 'Digitakt II needs a linked .syx, --stock and --emu SHARC_LIVE for a paired cold boot' }
    return { emulator: true, commands: [[ctx.digikitPython || 'python3', '-B', 'scripts/digitakt-ii-rehearse.py',
      ...args, '--emu', ctx.emu, '--stock', ctx.stock]] }
  }
  if (!ctx.unit?.available) return { skip: ctx.unit?.reason ?? 'Digitakt II needs --link' }
  return { commands: [py('scripts/digitakt-ii-bench.py', step, ...args, '--out', ctx.out,
    ...(ctx.id ? ['--module', ctx.id] : []), ...(ctx.identity ? ['--identity', ctx.identity] : []),
    ...(ctx.dt2Trial ? ['--trial'] : []), ...(ctx.dt2Audio ? ['--audio'] : []),
    ...(ctx.dt2Trig ? ['--trig', ctx.dt2Trig] : []), ...(step === 'soak' ? ['--seconds', String(ctx.soakSeconds)] : []))],
    ...(step === 'restore' ? { compare: 'unit-read' } : {}), why: /^(?:Digitakt II: |No answer: |Need exactly one MIDI ).+$/m }
}

/** A step for a machine other than the Octatrack: its own tool from MACHINE_STEPS, or the gap. */
function machinePlan(step, ctx) {
  const name = ctx.machineName ?? ctx.machine, image = ctx.pkg ?? (ctx.linkable ? builtPackage(ctx) : undefined)
  if (step.id === 'build') {
    if (ctx.pkg) return { commands: [] }
    if (ctx.linkable) return { commands: [node('scripts/link-image.mjs', '--stock', ctx.stock, '--version', ctx.label, '--out', image, '--elemod', ctx.elemod, ...(dt2(ctx) ? ['--receipt', ctx.identity] : []), ...(ctx.kind === 'module' ? ['--module', ctx.machine + ':' + ctx.id] : []))] }
    return { skip: ctx.platform === 'elemod' ? 'no test image: pass --package IMAGE.syx, or --stock STOCK.syx --elemod BASE.elemod --label XX01 to link one (scripts/link-image.mjs; a development base: npm run machine:base -- ' + ctx.machine + ' --stock STOCK.syx --dev --out DIR)' : 'name the build with --package FILE (its revision and SHA-256)' }
  }
  const own = MACHINE_STEPS[ctx.machine]?.[step.id]
  if (own) return own(ctx, image)
  return { skip: (GAP[step.id] ?? GAP.unit)(name) }
}

// A listed module whose record the run replaces: an update (the record names the version before it), or a first release
// whose code changed after its qualification, before it was published (recordStale: the record names an earlier source).
const updateOf = ctx => !!ctx.manifest?.tests?.qualification && (ctx.manifest.tests.qualification.moduleVersion !== ctx.manifest.version || !!ctx.recordStale)

/** The commands each step runs for this target, or why it is not run. Pure: everything it reads is in ctx. */
export function plan(step, ctx) {
  const module = ctx.kind === 'module', pkg = ctx.pkg ?? builtPackage(ctx)
  const set = (ctx.setPackages ?? []).join(',')
  if (other(ctx) && !['software', 'by-hand', 'developer'].includes(step.id)) return machinePlan(step, ctx)
  switch (step.id) {
    case 'software':
      if (!module) return { commands: [npmRun('sdk:check')] }
      if (!ctx.source) return { skip: 'no module source for ' + ctx.id + ' in this checkout' }
      // A listed module's update: its qualification record names the version before it until this run's evidence is written in.
      return { commands: [npmRun('module:doctor', ...(ctx.draft ? ['--draft'] : updateOf(ctx) ? ['--procedure'] : []), ctx.id)] }
    case 'compat':
      if (!module) return { commands: [npmRun('modules:compat')] }
      if (!ctx.source) return { skip: 'no module source for ' + ctx.id + ' in this checkout' }
      if (ctx.draft) return { skip: 'a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1)' }
      return { commands: [npmRun('modules:compat', ctx.id)] }
    case 'build':
      if (ctx.pkg) return { commands: [] }
      if (!module) return { commands: [] }
      return { commands: [npmRun('module:dev', ctx.id, '--build-only', ...(ctx.draft === false && ctx.alsoDraft ? ['--listed'] : []), '--out', pkg)] }
    case 'cost-model':
      if (!ctx.tools?.cycleScan) return { skip: 'the DSP cycle scan (' + SCAN_TOOL + ') is not in this checkout: merge main' }
      return { commands: [node(SCAN_TOOL, 'check')] }
    case 'emulator': {
      if (ctx.target === 'emulator') return { skip: 'steps 6 to 10 run on the emulator (--target emulator)' }
      if (ctx.emulatorSocket) return { commands: [module ? node('scripts/device.mjs', 'test', pkg, '--seconds', '20', '--emulator', '--socket', ctx.emulatorSocket)
        : node('scripts/device.mjs', 'test-set', set, '--seconds', '20', '--split', '--emulator', '--socket', ctx.emulatorSocket)], emulator: true, failOn: REFUSED }
      const r = ctx.rehearsal
      if (!r || r.missing) return { skip: 'no emulator session: ' + (r?.missing ?? 'pass --emulator OT_EMU and --twin DIR') }
      if (ctx.streams && r.channel === false) return { skip: NO_STREAM + ' (the development twin ' + (r.identity ?? r.image) + ')' }
      // Its own session (scripts/octatrack-emulator/session.mjs), and in it the unit's cases: read, the scripted pass, put back.
      const sockets = sessionSockets(r.dir)
      const emu = { ...ctx, target: 'emulator', share: sockets.share, devSocket: sockets.dev, out: join(ctx.out, 'emulator') }
      const [read, pass, back] = ['unit-read', 'unit-pass', 'restore'].map(id => plan(STEPS.find(s => s.id === id), emu))
      const commands = [...read.commands, ...pass.commands, ...back.commands]
      return { commands, emulator: true, failOn: pass.failOn, same: [read.commands.length - 1, read.commands.length + pass.commands.length + (back.compareAt ?? 0)], env: sessionEnv(sockets),
        session: { emulator: r.emulator, image: r.image, dir: r.dir, dsp: module ? undefined : true, package: pkg },
        twin: `the development twin ${r.identity ?? r.image} in ot_emu, not hardware evidence` }
    }
    case 'unit-read':
      return { commands: [node('scripts/device.mjs', 'status', '--socket', ctx.share), partRead(ctx), node('scripts/device.mjs', 'do', 'inventory', '--socket', ctx.share)], why: NOT_PUT_BACK }
    case 'unit-pass':
      if (!module) return { commands: [node('scripts/device.mjs', 'test-set', set, '--seconds', '30', '--split', '--socket', ctx.share)], failOn: REFUSED }
      return { commands: [npmRun('device:test', '--share', ctx.share, '--testing-entry', join(ctx.out, 'device-test.md'),
        ...(ctx.tools?.soak ? [] : ['--soak', String(ctx.soakSeconds)]), pkg)] }
    case 'soak': {
      if (ctx.target === 'emulator' && ctx.tools?.soak) return { skip: 'the fast soak sends USB MIDI to the unit\'s port, which the emulator has not' }
      if (!ctx.tools?.soak) return module ? { inside: 'unit-pass', note: 'ran inside the scripted pass as device:test --soak ' + ctx.soakSeconds + '; the fast seeded soak (' + SOAK_TOOL + ', pull request #1770) is not in this checkout yet' }
        : { skip: 'the fast seeded soak (' + SOAK_TOOL + ', pull request #1770) is not in this checkout yet' }
      const soak = node(SOAK_TOOL, '--seconds', String(ctx.soakSeconds), ...soakPrograms(ctx), ...soakOptions(ctx), '--log', join(ctx.out, 'soak.json'))
      // A module soaks inside a test of its own, rolled back at the end; a base soaks with whatever the unit runs. Its program
      // changes and CCs move the pattern and edit the Part, so step 9 starts where step 6 did, with the Part reloaded.
      return module ? { commands: [soak, partRestore(ctx)], why: SOAK_WHY, hardwareCheck: node('scripts/device.mjs', 'test', pkg, '--seconds', String(ctx.soakSeconds + 300), '--socket', ctx.share) }
        : { commands: [soak, partRestore(ctx)], why: SOAK_WHY }
    }
    case 'cost-unit':
      if (ctx.target === 'emulator') return { skip: EMULATOR_FIGURES }
      if (module && ctx.baseBound) return { skip: 'a base-bound package: device:price leaves it out, since a development twin does not trust it' }
      // A base changes no package's own code, so it reprices none (owner, 19 December 2026: pricing ~80 packages took two hours
      // and measured nothing the release changed); --price-modules names those it does change.
      if (!module && !ctx.priceModules) return { skip: 'a base reprices no package: pass --price-modules with any whose code this base changes' }
      // A module also reads its instance curve and runs the admission test (alone on the empty and the medium pattern: admitted,
      // nothing dropped), and device:price fails the step when either does not carry a release (owner, 23 November 2026).
      // --price-base names the base for the record: then the price and the curve land in the module's folder, a draft's too.
      // Only an effect or a machine has instances to curve; another module (USB Audio, a utility) is priced at rest alone.
      return { commands: [npmRun('device:price', '--share', ctx.share, '--out', join(ctx.out, 'price.json'), '--scene', ctx.scene ?? DEFAULT_SCENE,
        ...(module && ctx.priceBase && ctx.source ? ['--write', '--base', ctx.priceBase] : []),
        ...(module ? [...(ctx.instances !== false ? ['--curve', ctx.curveTracks ?? CURVE_TRACKS] : []), ...(ctx.pickPattern ? ['--pick-pattern', ctx.pickPattern] : []), ...(ctx.measurePattern ? ['--measure-pattern', ctx.measurePattern] : []), pkg] : ctx.priceModules ?? []))] }
    case 'restore':
      return { commands: [node('scripts/device.mjs', 'do', 'inventory', '--socket', ctx.share), partRestore(ctx)], compare: 'unit-read', compareAt: 0, why: NOT_PUT_BACK }
    case 'by-hand': return { todo: byHand(ctx) }
    case 'developer': return { todo: developerItems(ctx) }
  }
  throw new Error('No step ' + step.id)
}

/** The last line of the output that reads as JSON: device.mjs's inventory step prints one. */
export function lastJson(text) {
  for (const line of (text ?? '').trim().split('\n').reverse()) { try { return JSON.parse(line) } catch { /* not this line */ } }
  return undefined
}
/** What step 6 reads and step 10 compares: device.mjs's inventory, or the label of the flashed image a link's ident prints
 * (rytm_link.py ident names it also while another image runs from RAM, so an equal label means the flash was not written). */
export const reading = text => lastJson(text) ?? (/^label: (.*)$/m.exec(text ?? '') ? { label: /^label: (.*)$/m.exec(text)[1] } : undefined)

/** Run the steps in `ids`, in the fixed order, stopping at the first failure. deps.exec(argv, logFile) -> {code, output};
 * deps.start(argv, logFile) -> {waitFor(regex, ms), stop()} for a test held across another command. */
export async function runSteps(ids, ctx, deps, results = []) {
  const failed = () => results.find(result => result.status === 'failed')
  for (const step of STEPS.filter(step => ids.includes(step.id))) {
    const result = { id: step.id, title: titleOf(step, ctx), layer: LAYER[step.id], unit: !!step.unit, status: 'not run', commands: [], seconds: 0 }
    if (step.unit && ctx.target === 'emulator') result.emulator = true
    results.push(result)
    const stop = failed()
    // Step 9 asks for an instance curve only when the package has instances: read here, as the unit steps run in a process of their own.
    if (step.id === 'cost-unit' && ctx.kind === 'module' && ctx.instances === undefined) try { ctx.instances = deps.instances?.(ctx.id, ctx.pkg ?? builtPackage(ctx)) } catch { /* unread: it still asks */ }
    // Steps 5 and 6 judge a stream module's base: the package is built by then.
    if (['emulator', 'unit-read'].includes(step.id) && ctx.kind === 'module' && !other(ctx) && ctx.streams === undefined) try { ctx.streams = deps.streams?.(ctx.pkg ?? builtPackage(ctx)) } catch { /* unread: not judged */ }
    const p = plan(step, ctx)
    result.commands = [...(p.hardwareCheck ? [p.hardwareCheck] : []), ...(p.commands ?? [])].map(shown)
    if (p.emulator) result.emulator = true
    if (ctx.halt) { result.reason = ctx.halt; continue }
    // Put back runs after a failed unit step too, once the unit was read: a soak that failed has still edited the Part.
    const putBack = step.always && results.some(r => r.id === 'unit-read' && r.status === 'passed')
    if (stop && stop !== result && !putBack) { result.reason = `stopped: step ${STEPS.findIndex(s => s.id === stop.id) + 1} (${stop.title}) failed`; continue }
    if (p.skip) { result.reason = p.skip; continue }
    if (step.unit && !ctx.unit?.available) { result.reason = ctx.unit?.reason ?? 'no unit session'; continue }
    if (p.todo) { result.status = 'to do'; result.todo = p.todo; continue }
    if (p.inside) {
      const host = results.find(r => r.id === p.inside)
      result.status = host?.status === 'passed' ? 'passed' : 'not run'
      result.reason = p.note
      continue
    }
    const started = deps.now()
    const log = join(ctx.out, 'logs', `${String(STEPS.indexOf(step) + 1).padStart(2, '0')}-${step.id}.log`)
    result.log = relative(ctx.out, log)
    // Step 5's own emulator session: one that does not start leaves the step not run, with why; the change is not at fault.
    let session, lost
    if (p.session) {
      try { session = await deps.session(p.session, log) } catch (error) {
        result.reason = 'the emulator session did not start: ' + error.message + ' (' + p.twin + ')'
        result.seconds = Math.round((deps.now() - started) / 100) / 10
        continue
      }
      session.ended?.then(why => { lost = why })
    }
    const env = p.env ?? ctx.env
    try {
      let test
      if (p.hardwareCheck) {
        test = deps.start(p.hardwareCheck, log, env)
        await test.waitFor(/^test:.*running$/m, 60000)
      }
      const outputs = [], codes = []
      let code = 0
      for (const argv of p.commands) {
        let run = await deps.exec(argv, log, env)
        // A USB function's install or removal (USB Audio) takes the unit off USB while the host enumerates it again: a
        // reading that found it away is asked again for up to 40 s. Only readings: nothing they send presses a key.
        for (const until = deps.now() + 40000; run.code !== 0 && UNIT_AWAY.test(run.output ?? '') && reads(argv) && deps.now() < until;) {
          await deps.wait(2000)
          run = await deps.exec(argv, log, env)
        }
        outputs.push(run.output ?? ''); codes.push(run.code)
        if (run.code !== 0) { code = run.code; result.reason = (p.why && (run.output ?? '').match(p.why)?.[0].slice(0, 400)) || `exit ${run.code}: ${shown(argv)}`; break }
      }
      const part = partReading(outputs.join('\n'))
      if (part?.summary) result.part = part.summary
      const refused = code === 0 && p.failOn && outputs.join('\n').match(p.failOn)
      if (refused) { code = 1; result.reason = refused[0].slice(0, 200) }
      if (test) {
        const end = await test.stop()
        if (/^(?:accepted|saved to the card)$/m.test(end.output ?? '')) { code ||= 1; result.reason ??= 'the test was kept: it must roll back' }
        else if (!/^rolled back/m.test(end.output ?? '')) { code ||= 1; result.reason ??= 'the test did not report its rollback' }
      }
      if (code === 0 && step.id === 'build') {
        ctx.pkg ??= builtPackage(ctx)
        if (!deps.exists(ctx.pkg)) { code = 1; result.reason = 'no package at ' + ctx.pkg }
        else ctx.build.package = { path: ctx.pkg, sha256: deps.sha256(ctx.pkg) }
      }
      // The base step 6's status names is the twin `device boot` last started: one without the channel fails here, before any pick.
      const booted = ctx.booted?.identity?.slice(0, 16)
      if (code === 0 && step.id === 'unit-read' && ctx.streams && ctx.booted?.channel === false && outputs[0]?.includes('base ' + booted)) { code = 1; result.reason = NO_STREAM + ' (base ' + booted + ')' }
      if (code === 0 && step.id === 'unit-read') { ctx.startInventory = reading(outputs.at(-1)); if (part?.banks) ctx.partStart = part }
      // The inventory is compared whenever its own command ran, also when the Part could not be put back after it.
      const at = p.compareAt ?? p.commands.length - 1
      if (p.compare && codes[at] === 0) {
        const now = reading(outputs[at])
        if (JSON.stringify(now) !== JSON.stringify(ctx.startInventory)) {
          const why = 'the inventory differs from the one read first: ' + JSON.stringify(ctx.startInventory) + ' then ' + JSON.stringify(now)
          result.reason = code ? result.reason + '; and ' + why : why
          code ||= 1
        }
      }
      if (code === 0 && p.same) {
        const [first, last] = p.same.map(index => reading(outputs[index]))
        if (JSON.stringify(first) !== JSON.stringify(last)) { code = 1; result.reason = 'the inventory differs from the one read first: ' + JSON.stringify(first) + ' then ' + JSON.stringify(last) }
      }
      if (dt2(ctx) && code === 0 && (step.unit || step.id === 'emulator')) {
        const measurement = lastJson(outputs.at(-1))
        if (!measurement || typeof measurement !== 'object') throw new Error('Digitakt II step returned no evidence')
        result.measurement = measurement
        if (step.id === 'cost-unit') result.reason = measurement.freeCycles + ' DSP cycles free at the peak since boot. Observed workload only'
        if (step.id === 'soak') result.reason = measurement.samples + ' readings in ' + measurement.seconds + ' s. ' +
          (measurement.audio ? measurement.audio.frames + ' stereo frames captured at 48 kHz. Review dt2-main.wav' : 'No playback inference')
      }
      result.status = code === 0 ? 'passed' : 'failed'
    } catch (error) {
      result.status = 'failed'
      result.reason = error.message
    }
    if (session) {
      await session.stop()
      if (result.status === 'failed' && lost) result.reason += '; ' + lost
      result.reason = result.reason ? result.reason + ' (' + p.twin + ')' : p.twin
    }
    result.seconds = Math.round((deps.now() - started) / 100) / 10
  }
  return results
}

/** The preflight's command: read-only requests (with --midi, one tune request through the soak's MIDI bridge) that find in
 * seconds what failed unit runs minutes in (25 November 2026). Null where it has nothing to check. A module's pick goes on
 * the pattern the unit is on (device:test), so a module's run checks that pattern too; the emulator gets neither the pick's
 * admission nor the soak. */
export function preflightCommand(ctx) {
  if (other(ctx) || !ctx.unit?.available) return null
  const unit = ctx.target !== 'emulator'
  return py(PREFLIGHT_TOOL, ...(unit && ctx.kind === 'module' ? ['--pick-pattern', String(ctx.pickPattern ?? 2)] : []), ...(unit && ctx.tools?.soak ? ['--midi', SOAK_MIDI, ...(ctx.soak?.programs ? [] : ['--soak-bank'])] : []))
}

/** The problems the preflight printed, one with its fix each; none when it passed or had nothing to check. */
export async function preflight(ctx, deps, log) {
  const argv = preflightCommand(ctx)
  if (!argv) return []
  const run = await deps.exec(argv, log, ctx.env)
  if (run.code === 0) return []
  const lines = (run.output ?? '').split('\n').filter(line => line.startsWith('preflight: ')).map(line => line.slice('preflight: '.length))
  return lines.length ? lines : [`exit ${run.code}: ${shown(argv)}`]
}

/** Step 6 failed by the preflight's problems: nothing after it ran. */
function notReady(ctx, results, problems, log) {
  Object.assign(results.find(result => result.id === 'unit-read'), { status: 'failed', reason: 'the unit is not ready: ' + problems.join('; '), log: relative(ctx.out, log) })
  return results
}

/** The unit steps, after the preflight: a problem it finds fails step 6 before anything is installed. */
export async function unitSteps(ctx, deps, results = []) {
  const ids = STEPS.filter(step => step.unit).map(step => step.id), log = join(ctx.out, 'logs', '06-preflight.log')
  const problems = await preflight(ctx, deps, log)
  if (!problems.length) return runSteps(ids, ctx, deps, results)
  await runSteps(ids, { ...ctx, halt: NOT_READY }, deps, results)
  return notReady(ctx, results, problems, log)
}

/** The whole procedure: the steps before the unit here, the unit steps in one turn of the unit queue when there is one. */
export async function runProcedure(ctx, deps) {
  const local = STEPS.filter(step => !step.unit && !step.hand).map(step => step.id)
  const unit = STEPS.filter(step => step.unit).map(step => step.id)
  // The preflight before step 1, unless another session's turn holds the unit: what it reads then is that run's (a Part it
  // changed), so it waits for this run's own turn, where it runs again.
  const early = join(ctx.out, 'logs', '00-preflight.log')
  const problems = ctx.tools?.unitQueue && ctx.target !== 'emulator' && await deps.unitBusy?.(ctx.machine || 'octatrack') ? [] : await preflight(ctx, deps, early)
  if (problems.length) return notReady(ctx, await runSteps(STEPS.map(step => step.id), { ...ctx, halt: NOT_READY + ', before step 1' }, deps), problems, early)
  const results = await runSteps(local, ctx, deps)
  const blocked = results.some(result => result.status === 'failed')
  if (!blocked && ctx.unit?.available && ctx.tools?.unitQueue && ctx.target !== 'emulator') {
    const file = join(ctx.out, dt2(ctx) ? 'unit-steps-' + randomUUID() + '.json' : 'unit-steps.json')
    const argv = ['npm', 'run', 'unit', '--', 'run', '--unit', ctx.machine || 'octatrack', '--note', `test:procedure ${ctx.id ?? 'base'} ${ctx.build.revision.slice(0, 8)}`, '--expect', ctx.kind === 'base' ? '45m' : '15m', '--',
      'node', 'scripts/test-procedure.mjs', ...(ctx.kind === 'base' ? ['--base', ...(other(ctx) ? [ctx.machine] : [])] : [other(ctx) ? ctx.machine + ':' + ctx.id : ctx.id]), '--package', ctx.pkg, '--share', ctx.share, '--out', ctx.out, ...(ctx.passOn ?? []),
      ...(dt2(ctx) ? ['--unit-digest', ctx.build.package.sha256] : []),
      '--soak-seconds', String(ctx.soakSeconds), ...soakFlags(ctx), ...(ctx.scene ? ['--scene', ctx.scene] : []), ...(ctx.pickPattern ? ['--pick-pattern', ctx.pickPattern] : []), ...(ctx.measurePattern ? ['--measure-pattern', ctx.measurePattern] : []), ...(ctx.devSocket ? ['--dev-socket', ctx.devSocket] : []),
      // step 9 runs in here: without these it priced the module without writing it (USB Audio 0.4.2, 27 November 2026)
      ...(ctx.curveTracks ? ['--price-tracks', ctx.curveTracks] : []),
      ...(ctx.priceBase ? ['--price-base', ctx.priceBase] : []), ...(ctx.priceModules ? ['--price-modules', ctx.priceModules.join(',')] : []), '--unit-phase', file]
    const started = deps.now(), run = await deps.exec(argv, join(ctx.out, 'logs', 'unit-queue.log'))
    const inner = deps.exists(file) ? JSON.parse(deps.read(file)) : null
    if (inner) results.push(...inner)
    else {
      await runSteps(unit, { ...ctx, unit: { available: false, reason: 'the unit queue run ended without a result (exit ' + run.code + ')' } }, deps, results)
      results.find(result => result.id === 'unit-read').status = 'failed'
      results.find(result => result.id === 'unit-read').seconds = Math.round((deps.now() - started) / 100) / 10
    }
  } else if (blocked) await runSteps(unit, ctx, deps, results)
  else await unitSteps(ctx, deps, results)
  await runSteps(STEPS.filter(step => step.hand).map(step => step.id), ctx, deps, results)
  return results
}

/** Where a change touches, the edge cases it asks for: a starting list from the manifest and the changed files, never the whole
 * answer (docs/TEST_PROCEDURE.md#edge-cases). */
export const TOUCHES = [
  { when: c => c.manifest?.compatibility?.effectId != null, touches: 'an effect slot', ask: 'FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays', see: 'MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026' },
  { when: c => (c.manifest?.compatibility?.uiClaims ?? []).some(claim => claim.startsWith('key:')), touches: 'a key gesture', ask: 'the gesture in menus, SETUP pages, dialogs and the message box; a quick second press; a module holding a neighbouring gesture; each modifier (FUNC, SCENE A, SCENE B, a held trig) held before the window opens and pressed once it is open, the Part\'s working copy still equal to its saved one after (a screen check misses a silent lock)', see: 'OCTATRACK_MODULE_EDGE_CASES.md#key-gestures-in-windows' },
  { when: c => (c.manifest?.compatibility?.uiClaims ?? []).some(claim => claim.startsWith('screen:')), touches: 'a page of its own', ask: 'the page open when a test ends or a module is removed; the page open during a Part or bank change', see: 'OCTATRACK_DRIVING.md' },
  { when: c => c.manifest?.category === 'machines', touches: 'a track machine', ask: 'the project naming it after it is removed (MISSING); a Part change into a Part that uses it while playing', see: 'OCTATRACK_MODULE_EDGE_CASES.md#projects-and-the-installed-modules' },
  { when: c => ['playback', 'midi-usb', 'scenes'].includes(c.manifest?.category), touches: 'timing', ask: 'the slowest and fastest tempo, track speed and swing; pattern and bank changes on the beat; the arranger', see: 'module-guides/sequencing.md' },
  { when: c => /\b(buffer|memory|pool|bytes|words)\b/i.test(JSON.stringify(c.manifest?.resources?.storage ?? '')), touches: 'memory', ask: 'the module pool nearly full; a delay buffer next to it; the largest set it can join', see: 'OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code' },
  { when: c => c.kind === 'module', touches: 'persistence', ask: 'saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it', see: 'OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving' },
  { when: c => c.files.some(f => /loader|modset|runtime/i.test(f)), touches: 'the loader', ask: 'install, replace, remove and recover; a set the base refuses rolls back whole; the pool full; a test that expires with a page open', see: 'OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code' },
  { when: c => c.files.some(f => /(^|\/)dsp|\.asm$/i.test(f)), touches: 'DSP code', ask: 'DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides', see: 'OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load' },
  { when: c => c.files.some(f => /usb|ep0|bench/i.test(f)), touches: 'the USB link', ask: 'USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect', see: 'OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0' },
  { when: c => c.files.some(f => /status\.|cpu|guard/i.test(f)), touches: 'load and admission', ask: 'the pick at the 85 % line with the delays quiet and open; the guard counters while playing', see: 'OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load' },
  { when: c => c.files.some(f => /boot|startup|restore|flash/i.test(f)), touches: 'boot and restore', ask: 'PROJ held at power-on; the restore held back; a RAM boot back to the flashed base', see: 'OCTATRACK_MODULE_EDGE_CASES.md#boot-and-power' },
  { when: c => c.kind === 'base', touches: 'every installed module', ask: 'the largest set installs and recovery restores the starting inventory; the starting modules after the RAM boot back', see: 'TEST_PROCEDURE.md#what-a-base-adds' },
]
function dt2Cases(ctx) {
  const cases = [
    ['USB', 'check MIDI, Audio/MIDI and Overbridge, then reconnect during playback'],
    ['load', 'record the busiest pattern with all intended effects active and check the worst DSP peak'],
    ['recall', 'check saved settings after a project switch and both normal and SETTINGS-held startup'],
  ]
  if (ctx.kind === 'module') cases.push(['module set', 'try the module beside the saved set, Undo, then compare the inventory'])
  if (ctx.manifest?.category === 'machines') cases.push(['track machine', 'trigger multiple tracks, change machines while playing and check sample locks, endpoints and note release'])
  return cases.map(([touches, ask]) => ({ touches, ask, see: '../' + dt2Checks }))
}
export const suggestEdgeCases = context => dt2(context) ? dt2Cases(context) : TOUCHES.filter(rule => rule.when({ files: [], ...context })).map(({ touches, ask, see }) => ({ touches, ask, see }))

const STATUS_WORD = { passed: 'passed', failed: '**failed**', 'not run': 'not run', 'to do': 'to do' }
const cell = text => String(text ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ')

/** The record as a TESTING.md entry (or, for a base, a docs/verification/ record), with the lines the pull request takes. */
export function recordMarkdown(record) {
  const { target, build, steps } = record, sha = build.package?.sha256
  const what = target.kind === 'base' ? `${target.machine} base ${target.version ?? ''}`.trim() : `${target.id} ${target.version ?? ''}`.trim()
  // Reading the unit is not testing it: the line needs the scripted pass on the unit (a Rytm without cases reads it only).
  const unitRan = steps.some(step => step.id === 'unit-pass' && step.status === 'passed' && !step.emulator)
  const dt2Take = dt2(target) && steps.find(s => s.id === 'soak' && s.status === 'passed')?.measurement?.audio
  const dt2Failure = dt2(target) && steps.find(step => step.unit && step.status === 'failed')
  const emulated = steps.some(step => step.unit && step.status === 'passed' && step.emulator)
  const lines = [`### Test procedure: ${what}, ${record.date}`, '',
    `Build: revision \`${build.revision.slice(0, 12)}\`${build.dirty ? ' with uncommitted changes' : ''}, ${build.package ? `package \`${basename(build.package.path)}\` SHA-256 \`${sha}\`` : 'no package named'}. ` +
    `\`${record.command}\`, ${record.seconds} s. Emulator results are not hardware evidence; only what ran on the unit is.`, '',
    ...(dt2(target) && record.scene ? ['Workload reported by the operator: ' + record.scene, ''] : []),
    '| # | Step | Layer | Result | Command | Evidence |', '|---|---|---|---|---|---|',
    ...steps.map((step, index) => `| ${index + 1} | ${step.title}${step.emulator ? ' (emulator)' : ''} | ${step.layer === 'target' ? (step.emulator ? 'emulator' : 'unit') : step.layer ?? ''} | ${STATUS_WORD[step.status]}${step.reason ? ': ' + cell(step.reason) : ''}${step.part && step.status === 'passed' ? (step.reason ? '; ' : ': ') + cell(step.part) : ''} | ${step.commands.map(c => '`' + cell(c) + '`').join('<br>')} | ${step.log ?? ''} |`),
    '', '#### Edge cases for this change', '',
    'Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:', '',
    ...(record.edgeCases.suggested.length ? record.edgeCases.suggested.map(s => `- ${s.touches}: ${s.ask} (docs/${s.see})`) : ['- nothing matched: read the diff']), '',
    '| Case | Why this change makes it a risk | How run | Result |', '|---|---|---|---|', '| | | | |', '',
    ...(dt2Take ? ['Stereo USB capture: ' + dt2Take.frames + ' frames at 48 kHz. PCM SHA-256 `' + dt2Take.pcmSha256 + '`. Check the recording for clicks and dropouts.', ''] : []),
    '#### Left for the submitter at their unit', '', ...developerItems(target).map(item => '- ' + item), '',
    '#### For the pull request', '',
    dt2Failure ? 'Unit check failed at ' + dt2Failure.title + '. Do not qualify this run.'
      : dt2(target) && unitRan && sha ? 'Tested on a unit: Digitakt II ' + sha.slice(0, 12) + '. Controller, inventory and audio counters only. Playback and release checks remain manual.'
      : unitRan && sha ? `Tested on a unit: package ${sha.slice(0, 12)}, <model and OS>, test:procedure steps ${steps.map((s, i) => s.unit && s.status === 'passed' ? i + 1 : null).filter(Boolean).join(', ')}; the developer's stage <done or not yet>.`
      : emulated ? 'Not tested on a unit: steps 6 to 10 ran on the emulator only (--target emulator), which is not hardware evidence.'
      : `Not tested on a unit: ${steps.find(step => step.unit)?.reason ?? 'the unit steps did not run'}.`,
    'Edge cases: the table above, one row a case (or "Edge cases: none, because …").', '']
  return lines.join('\n')
}

const profiles = root => { try { return JSON.parse(readFileSync(join(root, 'src/devices/machines.generated.json'), 'utf8')) } catch { return [] } }

/** `machine` (from `machine:id`) picks one machine's folder where two machines have a module of the same id (temp-save). */
function moduleContext(root, id, machine) {
  const ot = !machine || machine === 'octatrack'
  const listed = ot && existsSync(join(root, 'sdk/octatrack/modules', id)) && join(root, 'sdk/octatrack/modules', id), draft = ot && existsSync(join(root, 'sdk/drafts', id)) && join(root, 'sdk/drafts', id)
  // A module of another machine: its profile's module folder, as module:doctor finds them.
  const elsewhere = listed || draft ? null : profiles(root).find(profile => profile.id !== 'octatrack' && (!machine || profile.id === machine) && profile.sdk?.modules && existsSync(join(root, profile.sdk.modules, id)))
  const folder = listed || draft || (elsewhere && join(root, elsewhere.sdk.modules, id))
  const file = folder && ['octamod.module.json', 'modwerk.module.json'].map(name => join(folder, name)).find(path => existsSync(path))
  const manifest = file ? JSON.parse(readFileSync(file, 'utf8')) : null
  return { source: !!folder, draft: !listed && !!draft, alsoDraft: !!listed && existsSync(join(root, 'sdk/drafts', id)), manifest,
    machine: elsewhere?.id ?? (ot ? 'octatrack' : machine), version: manifest?.version }
}
const catalogue = root => JSON.parse(readFileSync(join(root, 'src/engine/assets/octatrack-module-packages.json'), 'utf8')).packages

/** The base's large set (step 7): every package the base trusts by itself, in catalogue order, leaving out a module that
 * declares a conflict with one already in, either way. The whole catalogue holds declared pairs (Kits and Pattern Sample
 * Locks, Synth and Quantizer, Vector and Synth), so the unit refused it outright (23 November 2026). */
export function largeSet(rows, conflictsOf) {
  const kept = []
  for (const row of rows.filter(r => !r.requiredBase))
    if (!kept.some(k => conflictsOf(k.id).includes(row.id) || conflictsOf(row.id).includes(k.id))) kept.push(row)
  return kept
}
const declaredConflicts = root => id => {
  try { return JSON.parse(readFileSync(join(root, 'sdk/octatrack/modules', id, 'octamod.module.json'), 'utf8')).compatibility?.conflicts ?? [] } catch { return [] }
}

/** Everything the steps read, from the arguments and the checkout. */
export function context(root, values, positionals, env = process.env) {
  const git = (...args) => { try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return '' } }
  const share = values.share ?? env.MODWERK_SHARE_SOCKET ?? '/tmp/modwerk-share.sock'
  // Inside an emulator session (npm run device:emulator -- … -- npm run test:procedure …) the unit steps run there.
  const target = values.target ?? (env.MODWERK_UNIT === 'emulator' ? 'emulator' : 'unit')
  if (!['unit', 'emulator'].includes(target)) throw new Error('--target is unit or emulator')
  const devSocket = values['dev-socket'] ?? (target === 'emulator' ? env.MODWERK_DEV_SOCKET : undefined)
  const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts ?? {}
  const rows = catalogue(root)
  let ctx = { kind: values.base ? 'base' : 'module', share, target, devSocket,
    // The session's line socket for device:test's steps; an emulator takes no turn of the unit queue.
    env: { ...(devSocket ? { MODWERK_DEV_SOCKET: devSocket } : {}), ...(target === 'emulator' ? { MODWERK_UNIT: 'emulator' } : {}) }, soakSeconds: Number(values['soak-seconds'] ?? 120),
    soak: { programs: values['soak-programs'], pcChannel: values['soak-pc-channel'], autoChannel: values['soak-auto-channel'] }, scene: values.scene, priceBase: values['price-base'], curveTracks: priceTracks(values['price-tracks']), pickPattern: values['pick-pattern'], measurePattern: values['measure-pattern'], emulatorSocket: values['emulator-socket'],
    tools: { cycleScan: existsSync(join(root, SCAN_TOOL)), soak: existsSync(join(root, SOAK_TOOL)), unitQueue: !!scripts.unit },
    build: { revision: git('rev-parse', 'HEAD') || 'unknown', dirty: !!git('status', '--porcelain', '--untracked-files=no') } }
  const named = positionals[0]
  if (ctx.kind === 'module') {
    if (!named) throw new Error('Name a module id or a package: npm run test:procedure -- <module id> | FILE.mwrm | --base')
    const file = named.endsWith('.mwrm') ? resolve(named) : null
    const qualified = !file && /^([a-z0-9-]+):([a-z0-9-]+)$/.exec(named)
    const id = file ? (basename(dirname(file)) !== 'modwerk-dev' && existsSync(join(root, 'sdk/octatrack/modules', basename(dirname(file)))) ? basename(dirname(file)) : basename(file, '.mwrm')) : qualified ? qualified[2] : named
    ctx = { ...ctx, id, ...moduleContext(root, id, qualified?.[1]) }
    const row = ctx.machine === 'octatrack' ? rows.find(r => r.id === id) : undefined
    ctx.baseBound = !!row?.requiredBase
    if (file || values.package) ctx.pkg = resolve(values.package ?? file)
    else if (values.published && dt2(ctx)) {
      const pin = dt2RuntimePin(root, id, ctx.version)
      if (pin.path.endsWith('.mwre')) throw new Error('Supply the complete member package with --package')
      ctx.pkg = join(root, pin.path)
    }
    else if (values.published) { if (!row) throw new Error(id + ' has no published Octatrack package'); ctx.pkg = join(root, 'public', row.path) }
    if (!ctx.source && !ctx.pkg) throw new Error('No module named ' + id + ' under sdk/octatrack/modules, sdk/drafts or another machine\'s module folder.')
  } else if ((positionals[0] ?? 'octatrack') === 'octatrack') {
    ctx.machine = 'octatrack'
    ctx.pkg = resolve(values.package ?? join(root, 'src/engine/assets/octatrack-base.elemod'))
    ctx.version = JSON.parse(readFileSync(join(root, 'sdk/machines/octatrack/base-versions.json'), 'utf8')).bases.at(-1)?.version
    ctx.setPackages = largeSet(rows, declaredConflicts(root)).map(r => join(root, 'public', r.path)).filter(path => existsSync(path))
    ctx.priceModules = values['price-modules'] ? values['price-modules'].split(',') : undefined
  } else {
    ctx.machine = positionals[0]
    if (!profiles(root).some(profile => profile.id === ctx.machine)) throw new Error('No machine named ' + ctx.machine + ' in sdk/machines/.')
    if (values.package) ctx.pkg = resolve(values.package)
  }
  if (other(ctx)) {
    const profile = profiles(root).find(item => item.id === ctx.machine)
    if (target === 'emulator') throw new Error('--target emulator drives an Octatrack emulator session; on ' + ctx.machine + ' the emulator is step 5 (--emu for the Rytm)')
    if (values.label && !/^[\x21-\x7e]{4}$/.test(values.label)) throw new Error('--label is the build\'s four-character label, new for every build (XX01)')
    Object.assign(ctx, { machineName: profile ? profile.name + (profile.variants?.length === 1 ? ' ' + profile.variants[0] : '') : ctx.machine, platform: profile?.sdk?.platform, label: values.label, emu: values.emu ?? env.RYTM_EMU,
      stock: values.stock && resolve(values.stock), elemod: values.elemod && resolve(values.elemod),
      passOn: [...(values.link ? ['--link'] : []), ...(values.label ? ['--label', values.label] : []), ...(values.cases ? ['--cases', values.cases] : [])] })
    ctx.linkable = profile?.sdk?.platform === 'elemod' && !!(ctx.stock && ctx.elemod && ctx.label)
    if (dt2(ctx)) {
      ctx.emu = values.emu && resolve(values.emu)
      ctx.digikitPython = env.MODWERK_DIGIKIT_PYTHON
      ctx.noEmulator = values['no-emulator']
      ctx.dt2Trial = values['dt2-trial']
      ctx.dt2Audio = values['dt2-audio']
      ctx.dt2Trig = values['dt2-trig']
      if (ctx.dt2Audio && ctx.dt2Trial) throw new Error('Run audio capture separately from a runtime trial')
      if (ctx.dt2Audio && (!values.link || values['no-unit'] || ctx.soakSeconds > 7200))
        throw new Error('--dt2-audio needs --link and at most 7200 seconds')
      if (ctx.dt2Trig !== undefined && (!/^(?:[1-9]|1[0-6])$/.test(ctx.dt2Trig) || !ctx.dt2Audio || !values.cases || ctx.dt2Trial))
        throw new Error('--dt2-trig takes 1–16 and requires --dt2-audio plus --cases on an installed build')
      ctx.unitDigest = values['unit-digest']
      ctx.identity = values.identity ? resolve(values.identity) : undefined
      if (ctx.dt2Trial && (!values.link || values['no-unit'] || !ctx.pkg?.endsWith('.mwrm') || !ctx.id))
        throw new Error('--dt2-trial needs a Digitakt II module, --link and a .mwrm package')
      if (values.link && !values['no-unit']) {
        if (!ctx.pkg && !ctx.linkable) throw new Error('Name the Digitakt II package or link an image before using --link')
        if (ctx.pkg?.endsWith('.syx') && !ctx.identity) throw new Error('Use --identity with the JSON receipt for the installed .syx')
        if (!Number.isInteger(ctx.soakSeconds) || ctx.soakSeconds < 1 || ctx.soakSeconds > 86400) throw new Error('Use 1 to 86400 whole seconds')
      }
    }
    const cases = join(root, RYTM, 'cases')
    // The Rytm's cases: a module's folder of them, or for a base the link's own (the top-level files; a folder runs every module's too).
    ctx.cases = values.cases ? [resolve(values.cases)] : ctx.machine !== 'analog-rytm-mkii' ? []
      : ctx.kind === 'module' ? [join(cases, ctx.id)].filter(path => existsSync(path)) : readdirSync(cases).filter(name => name.endsWith('.case')).sort().map(name => join(cases, name))
  }
  const stamp = new Date().toISOString().slice(0, 10)
  ctx.out = resolve(values.out ?? join(tmpdir(), 'modwerk-procedure', `${ctx.id ?? ctx.machine + '-base'}-${stamp}-${ctx.build.revision.slice(0, 8)}`))
  if (dt2(ctx)) {
    if (!ctx.pkg && ctx.linkable) ctx.identity = join(ctx.out, 'dt2-identity.json')
    if (ctx.identity) ctx.passOn.push('--identity', ctx.identity)
    if (ctx.dt2Trial) ctx.passOn.push('--dt2-trial')
    if (ctx.dt2Audio) ctx.passOn.push('--dt2-audio')
    if (ctx.dt2Trig) ctx.passOn.push('--dt2-trig', ctx.dt2Trig)
  } else if (values['dt2-trial'] || values['dt2-audio'] || values['dt2-trig'] || values.identity) throw new Error('Digitakt II options require a Digitakt II target')
  // Step 5's session sockets go in a short folder of their own: a Unix socket path is limited to about 104 characters.
  if (!other(ctx)) ctx.rehearsal = { ...rehearsal(values, env), dir: join(tmpdir(), 'mw-emu-' + process.pid) }
  if (!other(ctx)) try { ctx.booted = twinProofs(readFileSync(LAST_BOOT, 'utf8').trim()) } catch { /* nothing RAM-booted from this computer */ }
  ctx.unit = values['no-unit'] ? { available: false, reason: 'left alone with --no-unit' }
    : other(ctx) ? (values.link ? { available: true } : { available: false, reason: dt2(ctx) ? 'Digitakt II left alone. Use --link to check the running build' : MACHINE_STEPS[ctx.machine]?.['unit-read'] ? 'no --link: pass it to drive the unit over its development link (a RAM boot restarts it: with its owner\'s OK)' : GAP.unit(ctx.machineName) })
    : /^\d+$/.test(share) || existsSync(share) ? { available: true }
      : target === 'emulator' ? { available: false, reason: `no emulator session on ${share} (ot_emu --usb-host EMU, then MODWERK_DEV_SOCKET=DEV npm run device -- serve --emulator --socket EMU --share ${share}, and --dev-socket DEV here)` }
        : { available: false, reason: `no unit session on ${share} (npm run device -- serve --share ${share}; on a contributor's unit with their OK)` }
  ctx.files = git('diff', '--name-only', 'origin/main...HEAD').split('\n').filter(Boolean)
  return ctx
}

/** The record the files hold: JSON for programs, procedure.md for people. */
export function record(ctx, steps, { started, finished, command }) {
  return { procedure: 1, command, date: new Date(started).toISOString().slice(0, 10), started: new Date(started).toISOString(), finished: new Date(finished).toISOString(),
    seconds: Math.round((finished - started) / 1000),
    target: ctx.kind === 'base' ? { kind: 'base', machine: ctx.machine, version: ctx.version } : { kind: 'module', id: ctx.id, version: ctx.version, machine: ctx.machine, draft: !!ctx.draft },
    ...(dt2(ctx) && ctx.scene ? { scene: ctx.scene } : {}),
    build: ctx.build, unit: { ...ctx.unit, share: ctx.share, target: ctx.target ?? 'unit' },
    steps, edgeCases: { suggested: suggestEdgeCases({ kind: ctx.kind, machine: ctx.machine, manifest: ctx.manifest, files: ctx.files ?? [] }), cases: [] },
    developer: { status: 'to do', items: developerItems(ctx) } }
}

function realDeps(root) {
  const npm = argv => argv[0] === 'npm' && process.env.npm_execpath ? [process.execPath, process.env.npm_execpath, ...argv.slice(1)] : argv[0] === 'node' ? [process.execPath, ...argv.slice(1)] : argv[0] === 'python3' ? [pythonCommand(), ...argv.slice(1)] : argv
  const launch = (argv, log, env = {}) => {
    mkdirSync(dirname(log), { recursive: true })
    appendFileSync(log, '$ ' + shown(argv) + '\n')
    console.log('\n$ ' + shown(argv))
    const [command, ...args] = npm(argv)
    const child = spawn(command, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } })
    const state = { output: '' }
    const take = chunk => { const text = chunk.toString(); state.output += text; process.stdout.write(text); appendFileSync(log, text) }
    child.stdout.on('data', take); child.stderr.on('data', take)
    state.done = new Promise(done => child.once('close', (code, signal) => done(code ?? (signal ? 128 : 1))))
    return { child, state }
  }
  return {
    now: () => Date.now(),
    wait: ms => new Promise(resolve => setTimeout(resolve, ms)),
    exists: path => existsSync(path),
    read: path => readFileSync(path, 'utf8'),
    sha256: path => createHash('sha256').update(readFileSync(path)).digest('hex'),
    instances: (id, path) => hasInstances({ root, id, data: readFileSync(path) }),
    streams: path => packageStreams(readFileSync(path)),
    exec: async (argv, log, env) => { const { state } = launch(argv, log, env); const code = await state.done; return { code, output: state.output } },
    session: async (spec, log) => {
      const { package: pkg, ...own } = spec
      const dsp = own.dsp ?? packageRunsDsp(readFileSync(pkg))
      mkdirSync(dirname(log), { recursive: true })
      const line = `ot_emu session: ${shown([own.emulator, ...emulatorArgs({ image: own.image, bench: sessionSockets(own.dir).bench, dsp })])}, then device.mjs serve --emulator\n`
      appendFileSync(log, '$ ' + line); console.log('\n$ ' + line.trimEnd())
      return startSession({ ...own, dsp, log: text => { process.stdout.write(text); appendFileSync(log, text) } })
    },
    // Another session's turn on this machine's line (not a hold of this checkout's): its first line, which the run prints, else null.
    unitBusy: async machine => {
      const { checkoutOf, describe, laneDirectory, unitDirectory } = await import('./unit-queue.mjs'), queue = describe(laneDirectory(unitDirectory(), machine))
      if (queue.state !== 'held' || process.env.MODWERK_UNIT_TURN || queue.holder?.checkout === checkoutOf(root).checkout) return null
      console.log(`\n${queue.text.split('\n')[0]} The preflight waits for this run's own turn.`)
      return queue.text.split('\n')[0]
    },
    start: (argv, log, env) => {
      const { child, state } = launch(argv, log, env)
      let ended = false
      state.done.then(() => { ended = true })
      return {
        async waitFor(pattern, ms) {
          for (const until = Date.now() + ms; Date.now() < until; await new Promise(r => setTimeout(r, 250))) {
            if (pattern.test(state.output)) return
            if (ended) break
          }
          throw new Error('the test did not start: ' + state.output.trim().split('\n').slice(-3).join(' / '))
        },
        async stop() {
          // Windows: child.kill('SIGINT') ends the process without its handler rolling back
          // (octatrack-price.mjs). Recover afterwards so soak / unit tests leave an empty inventory.
          if (!ended) child.kill('SIGINT')
          let code = await Promise.race([state.done, new Promise(r => setTimeout(() => r('timeout'), 60000))])
          if (code === 'timeout') { child.kill('SIGKILL'); return { code: 1, output: state.output + '\nthe test did not end within 60 s: unplug USB, the base rolls back what was not kept' } }
          let output = state.output
          if (process.platform === 'win32' && !/^rolled back/m.test(output) && !/^recovered from /m.test(output)) {
            const share = env?.MODWERK_SHARE_SOCKET ?? process.env.MODWERK_SHARE_SOCKET ?? '47813'
            const recover = await new Promise(resolve => {
              const r = spawn(process.execPath, ['scripts/device.mjs', 'recover', '--socket', share], { cwd: root, env: { ...process.env, ...env } })
              let text = ''
              r.stdout?.on('data', c => { text += c }); r.stderr?.on('data', c => { text += c })
              r.on('exit', c => resolve({ code: c ?? 1, output: text }))
            })
            output += recover.output
            appendFileSync(log, recover.output)
            if (/recovered from |now normal,/m.test(recover.output)) output += '\nrolled back (Windows recover after SIGINT kill)\n'
          }
          return { code, output }
        },
      }
    },
  }
}

const OPTIONS = { base: { type: 'boolean' }, package: { type: 'string' }, published: { type: 'boolean' }, plan: { type: 'boolean' }, out: { type: 'string' },
  share: { type: 'string' }, 'no-unit': { type: 'boolean' }, 'emulator-socket': { type: 'string' }, 'soak-seconds': { type: 'string' }, 'soak-programs': { type: 'string' },
  'soak-pc-channel': { type: 'string' }, 'soak-auto-channel': { type: 'string' }, scene: { type: 'string' }, 'pick-pattern': { type: 'string' }, 'measure-pattern': { type: 'string' },
  'price-modules': { type: 'string' }, 'price-tracks': { type: 'string' }, 'price-base': { type: 'string' }, target: { type: 'string' }, 'dev-socket': { type: 'string' }, 'unit-phase': { type: 'string' }, help: { type: 'boolean', short: 'h' },
  'dt2-audio': { type: 'boolean' }, 'dt2-trig': { type: 'string' }, identity: { type: 'string' }, 'dt2-trial': { type: 'boolean' }, 'unit-digest': { type: 'string' },
  stock: { type: 'string' }, elemod: { type: 'string' }, label: { type: 'string' }, link: { type: 'boolean' }, cases: { type: 'string' }, emu: { type: 'string' },
  emulator: { type: 'string' }, twin: { type: 'string' }, 'no-emulator': { type: 'boolean' } }

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: OPTIONS })
  if (values.help || (!values.base && !positionals.length)) {
    console.log('Usage: npm run test:procedure -- <module id> | FILE.mwrm | --base [machine]  [--plan] [--package FILE] [--published] [--share SOCKET] [--no-unit]\n' +
      '         [--emulator OT_EMU --twin DIR | --no-emulator | --emulator-socket SOCK] [--target unit|emulator] [--dev-socket SOCK] [--out DIR] [--soak-seconds 120] [--soak-programs 0-3] [--soak-pc-channel 1] [--soak-auto-channel 1] [--scene TEXT] [--pick-pattern 2] [--measure-pattern 1] [--price-modules a,b] [--price-tracks T1,T3,T6,T7] [--price-base TEXT]\n' +
      '         Digitakt II: [--package IMAGE.syx --identity RECEIPT.json | --package FILE.mwrm | --published] [--link] [--dt2-trial] [--dt2-audio] [--dt2-trig 1..16] [--cases CASE.json] [--stock OS.syx --emu SHARC_LIVE]\n' +
      '         another machine: [--stock STOCK.syx --elemod BASE.elemod --label XX01] [--link] [--cases DIR] [--emu DTBOOT]   (docs/TEST_PROCEDURE.md)')
    process.exit(values.help ? 0 : 2)
  }
  let ctx
  try { ctx = context(ROOT, values, positionals) } catch (error) { console.error(error.message); process.exit(2) }
  // A listed module's record covers an earlier source of this version (a first release changed after its qualification).
  const tested = ctx.kind === 'module' && !ctx.draft && ctx.machine === 'octatrack' && ctx.manifest?.tests?.qualification, listedFolder = tested && join(ROOT, 'sdk/octatrack/modules', ctx.id)
  if (tested && existsSync(listedFolder)) ctx.recordStale = (await moduleNativeSourceSha256(listedFolder, ctx.manifest)) !== tested.sourceSha256
  const deps = realDeps(ROOT)
  if (values['unit-phase']) {
    if (dt2(ctx) && (!ctx.unit.available || ctx.unitDigest !== deps.sha256(ctx.pkg)))
      throw new Error('Digitakt II unit turn does not match step 3')
    // One turn of the unit queue: only the unit steps, their results for the run that started it.
    const results = await unitSteps(ctx, deps)
    writeFileSync(values['unit-phase'], JSON.stringify(results, null, 1) + '\n')
    process.exit(results.some(result => result.status === 'failed') ? 1 : 0)
  }
  if (values.plan) {
    console.log(`The test procedure for ${ctx.kind === 'base' ? 'the ' + (ctx.machineName ?? 'Octatrack') + ' base' : ctx.id + (other(ctx) ? ' (' + ctx.machineName + ')' : '')} (docs/TEST_PROCEDURE.md). Steps 6 to 10 on the ${ctx.target}: ${ctx.unit.available ? (other(ctx) ? 'its development link' : 'a session on ' + ctx.share) : ctx.unit.reason}.`)
    STEPS.forEach((step, index) => {
      const p = plan(step, ctx)
      const how = p.todo ? 'by hand: ' + p.todo.join('; ') : p.skip ? 'not run: ' + p.skip : step.unit && !ctx.unit.available ? 'not run: ' + ctx.unit.reason : p.inside ? p.note
        : (p.session ? 'its own session (' + p.twin + '): ' : '') + ([...(p.hardwareCheck ? [p.hardwareCheck] : []), ...(p.commands ?? [])].map(shown).join('  then  ') || 'hash ' + (ctx.pkg ?? 'the built package'))
      console.log(`${String(index + 1).padStart(2)}. ${titleOf(step, ctx)} [${LAYER[step.id] === 'target' ? ctx.target : LAYER[step.id]}]: ${how}`)
    })
    return
  }
  mkdirSync(ctx.out, { recursive: true })
  const started = Date.now()
  const steps = await runProcedure(ctx, deps)
  const command = 'npm run test:procedure -- ' + process.argv.slice(2).map(q).join(' ')
  const result = record(ctx, steps, { started, finished: Date.now(), command })
  writeFileSync(join(ctx.out, 'procedure.json'), JSON.stringify(result, null, 1) + '\n')
  writeFileSync(join(ctx.out, 'procedure.md'), recordMarkdown(result))
  console.log('\n' + steps.map((step, index) => `${String(index + 1).padStart(2)}. ${step.title}: ${step.status}${step.reason ? ' (' + step.reason + ')' : step.part ? ' (' + step.part + ')' : ''}`).join('\n'))
  console.log(`\nRecord: ${join(ctx.out, 'procedure.md')} and procedure.json, ${result.seconds} s. Fill in its edge-case table, run each case, then copy the entry to ` +
    (ctx.kind === 'base' ? 'docs/verification/<YYYY-MM-DD>-<topic>.md' : `the module's TESTING.md`) + ' and its last two lines to the pull request.')
  process.exitCode = steps.some(step => step.status === 'failed') ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
