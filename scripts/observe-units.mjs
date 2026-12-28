// SPDX-License-Identifier: GPL-3.0-or-later
// What a check really starts and reads, seen from outside the counts it keeps itself (scripts/work-units.mjs). Loaded into a
// Node process with `node --import ./scripts/observe-units.mjs` (NODE_OPTIONS carries it on to every Node process the check
// starts), it records each program started through node:child_process and each file or folder read under a module folder, and
// appends one JSON line for the process to the file MODWERK_OBSERVE names when the process exits:
//
//   { "pid", "ppid", "script", "step", "started": [[program, first argument]], "opened": ["read|list|stat <path>"] }
//
// Paths are relative to MODWERK_OBSERVE_ROOT (the working folder by default). scripts/observe_units.py does the same for Python
// with an audit hook. The budget test's probe (scripts/check-budget.mjs) reads the lines. Nothing happens without MODWERK_OBSERVE.
import childProcess from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { basename, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const file = process.env.MODWERK_OBSERVE
if (file) {
  // A path may come with the root as given or as the system resolves it (macOS: /var is /private/var).
  const given = process.env.MODWERK_OBSERVE_ROOT ?? process.cwd(), roots = [...new Set([given, fs.realpathSync(given)])]
  const within = path => roots.map(root => relative(root, path).split('\\').join('/')).find(name => !name.startsWith('..')) ?? null
  const started = [], opened = new Set()
  // A file or folder inside one module or draft folder (sdk/<machine>/modules/<id>/..., sdk/drafts/<id>/...).
  const inModule = /^sdk\/(?:[^/]+\/modules|drafts)\/[^/_.][^/]*(?:\/|$)/
  const touch = (op, path) => {
    if (typeof path !== 'string' && !(path instanceof URL) && !Buffer.isBuffer(path)) return
    let name
    try { name = within(resolve(path instanceof URL ? fileURLToPath(path) : String(path))) } catch { return }
    if (name && inModule.test(name)) opened.add(op + ' ' + name)
  }
  const wrap = (object, name, observe) => {
    const original = object?.[name]
    if (typeof original !== 'function') return
    const wrapped = function (...args) { try { observe(...args) } catch { /* observing never breaks the check */ } return original.apply(this, args) }
    for (const key of Object.keys(original)) wrapped[key] = original[key]
    object[name] = wrapped
  }
  for (const [op, names] of [['read', ['readFile', 'readFileSync', 'open', 'openSync', 'createReadStream']], ['list', ['readdir', 'readdirSync', 'opendir', 'opendirSync']],
    ['stat', ['stat', 'statSync', 'lstat', 'lstatSync', 'access', 'accessSync', 'existsSync', 'realpath', 'realpathSync']]]) {
    for (const name of names) {
      wrap(fs, name, path => touch(op, path))
      wrap(fs.promises, name, path => touch(op, path))
    }
  }
  // A program by its name, and the first argument it was given (a Git command, a script).
  const program = (command, args) => [basename(String(command)), Array.isArray(args) && args.length ? String(args[0]) : null]
  const words = command => { const [first, ...rest] = String(command).trim().split(/\s+/); return program(first, rest) }
  wrap(childProcess, 'spawn', (command, args, options) => started.push((options ?? args)?.shell ? words(command) : program(command, args)))
  wrap(childProcess, 'spawnSync', (command, args, options) => started.push((options ?? args)?.shell ? words(command) : program(command, args)))
  wrap(childProcess, 'execFile', (command, args) => started.push(program(command, args)))
  wrap(childProcess, 'execFileSync', (command, args) => started.push(program(command, args)))
  wrap(childProcess, 'exec', command => started.push(words(command)))
  wrap(childProcess, 'execSync', command => started.push(words(command)))
  wrap(childProcess, 'fork', script => started.push(['node', String(script)]))
  // ES modules that import these by name read the patched functions from here on.
  syncBuiltinESMExports()
  const script = process.argv[1] ? within(resolve(process.argv[1])) ?? process.argv[1] : null
  process.on('exit', () => {
    fs.appendFileSync(file, JSON.stringify({ pid: process.pid, ppid: process.ppid, script, step: process.env.MODWERK_WORK_STEP ?? null, started, opened: [...opened].sort() }) + '\n')
  })
}
