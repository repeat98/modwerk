// SPDX-License-Identifier: GPL-3.0-or-later
// Edit, build, hear: an Octatrack module from its source onto your unit, in one command.
//
//   npm run module:dev -- <id>                 # build it, then try it on the unit over USB; Ctrl-C or the end of the trial undoes it
//   npm run module:dev -- <id> --watch         # and again after every saved change (the running trial is undone first)
//   npm run module:dev -- <id> --build-only    # only the package; prints where it is
//   npm run module:dev -- <id> --emulator --socket SOCK   # ot_emu's USB bench instead of the unit
//   npm run module:dev -- <id> --pick T1:FX2   # and pick its effect on that slot once each trial runs (the name: manifest.py's, or T1:FX2:NAME)
//
// A draft (sdk/drafts/<id>) is staged under sdk/octatrack/modules/ while this runs, as module:doctor --draft does. The package is
// built by scripts/module-dev-package.py with the same builder as the site's packages, written outside the checkout, and loaded
// by `npm run device -- try`: a trial in RAM that is rolled back unless you keep it with `npm run device -- try FILE --accept`. The
// trial ends with a verdict from the unit's log: a crash, stall, frozen UI or skipped track it caused fails it (exit 1).
// Needs: the unit on a Modwerk base and the USB bridge (docs/OCTATRACK_DRIVING.md), m68k-elf binutils for ColdFire code and
// Octabam's dsp_asm for DSP code (docs/ADD_A_MODULE.md, The fast loop). No firmware, no Docker, no catalogue entry.
import { existsSync, mkdirSync, readFileSync, watch } from 'node:fs'
import { spawn } from 'node:child_process'
import { pythonCommand } from './python.mjs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { draftFolder, listedFolder, stageDraft } from './draft-stage.mjs'
import { mirrorOctatrackModules } from './mirror-octatrack-modules.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { values, positionals: [id, ...extra] } = parseArgs({ allowPositionals: true, options: {
  watch: { type: 'boolean', default: false },
  listed: { type: 'boolean', default: false },
  'build-only': { type: 'boolean', default: false },
  seconds: { type: 'string', default: '120' },
  out: { type: 'string' },
  socket: { type: 'string' },
  emulator: { type: 'boolean', default: false },
  pick: { type: 'string' },
  slots: { type: 'string' }, cycles: { type: 'string' }, 'cycles-kind': { type: 'string' }, state: { type: 'string' }, buffer: { type: 'string' },
} })
if (!id || extra.length || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || (values.pick !== undefined && !/^T[1-8]:FX[12](:.+)?$/i.test(values.pick))) {
  console.error('Usage: npm run module:dev -- <id> [--watch] [--build-only] [--listed] [--seconds 1-3600] [--out FILE] [--socket PATH] [--emulator] [--pick T1-8:FX1|FX2[:NAME]]\n' +
    '                     [--slots fx1|fx2|both] [--cycles N] [--cycles-kind executed|modeled|hardware] [--state N] [--buffer N]')
  process.exit(2)
}
const hasDraft = existsSync(draftFolder(root, id)), hasListed = existsSync(listedFolder(root, id))
if (!hasDraft && !hasListed) { console.error('No module named ' + id + ' under sdk/drafts or sdk/octatrack/modules. Start one with npm run module:new.'); process.exit(2) }
// A draft of a listed module's next version cannot be staged over the listed folder; build the listed one with --listed.
if (hasDraft && hasListed && !values.listed) { console.error('Both sdk/drafts/' + id + ' and sdk/octatrack/modules/' + id + ' exist. Give --listed to build the listed one; the draft of its next version is built once it replaces the listed folder on your branch.'); process.exit(2) }
const draft = hasDraft && !values.listed
const source = draft ? draftFolder(root, id) : listedFolder(root, id)
// --pick: each trial's rollback takes the pick away, so device.mjs picks again once every trial runs. Without a NAME, the chooser's (manifest.py).
let pick = values.pick
if (pick && !/:FX[12]:/i.test(pick)) {
  const manifest = join(source, 'manifest.py'), name = existsSync(manifest) && /fullname=b"([^"]+)"/.exec(readFileSync(manifest, 'utf8'))?.[1]
  if (!name) { console.error('--pick: ' + id + ' names no effect in a manifest.py fullname. Give the chooser\'s name: --pick ' + pick + ':NAME'); process.exit(2) }
  pick += ':' + name
}
const refresh = draft ? stageDraft(root, id) : () => {}
// octabam's tools read the untracked mirror of sdk/octatrack/modules; make it current first.
if (!draft) mirrorOctatrackModules(root)
// Built packages never go in the checkout (AGENTS.md): they live beside the system's temporary files.
const out = resolve(values.out ?? join(tmpdir(), 'modwerk-dev', id + '.mwrm'))
mkdirSync(dirname(out), { recursive: true })
const python = pythonCommand()
const figures = ['slots', 'cycles', 'cycles-kind', 'state', 'buffer'].flatMap(name => values[name] ? ['--' + name, values[name]] : [])
const device = [...(values.socket ? ['--socket', values.socket] : []), ...(values.emulator ? ['--emulator'] : [])]

const run = (command, args) => spawn(command, args, { cwd: root, stdio: 'inherit' })
const finished = child => new Promise(resolve => child.once('exit', (code, signal) => resolve(code ?? (signal ? 128 : 1))))

async function build() {
  refresh()
  const code = await finished(run(python, ['-B', 'scripts/module-dev-package.py', id, '-o', out, ...figures]))
  if (code === 0) console.log('Built ' + out + (draft ? ' from sdk/drafts/' + id : ''))
  else console.error('The build failed (above). Nothing was sent to the unit.')
  return code === 0
}
const trial = () => run(process.execPath, ['scripts/device.mjs', 'try', out, '--seconds', values.seconds, ...(pick ? ['--pick', pick] : []), ...device])

// Watch: one build, one trial at a time. A change undoes the running trial (SIGINT, as Ctrl-C does), rebuilds and tries again.
let current = null, pending = false, busy = false, timer = null
async function cycle() {
  if (busy) { pending = true; return }
  busy = true
  do {
    pending = false
    if (current) { const stopping = finished(current); current.kill('SIGINT'); await stopping; current = null }
    if (await build() && !values['build-only']) {
      current = trial()
      const mine = current
      finished(mine).then(code => { if (current === mine) { current = null; console.log((code === 0 ? 'Trial ended; its verdict is above.' : 'Trial failed (' + code + '): see above.') + ' Save a file to build and try again.') } })
    }
  } while (pending)
  busy = false
  console.log('Watching ' + source + ' (Ctrl-C to stop).')
}

if (values.watch) {
  watch(source, { recursive: true }, (_, name) => {
    if (!name || /(^|\/)(\.|__pycache__)|~$|\.sw.$/.test(name)) return
    clearTimeout(timer); timer = setTimeout(cycle, 300)
  })
  process.on('SIGINT', () => { if (current) current.kill('SIGINT'); process.exit(130) })
  await cycle()
} else {
  // Let Node drain the child exit callback. Forcing process.exit here can hang in V8 shutdown on Node 24.
  if (!await build()) process.exitCode = 1
  else if (!values['build-only']) {
    console.log('Trying it on the unit for ' + values.seconds + ' s' + (pick ? ', picking ' + pick + ' once it runs' : '') + '. Ctrl-C undoes it now; to keep it: npm run device -- try ' + out + ' --accept')
    process.exitCode = await finished(trial())
  }
}
