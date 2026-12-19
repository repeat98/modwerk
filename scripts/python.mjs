// The Python the checks and tools run in: the first of MODWERK_PYTHON, python3, python3.14, python3.13, python3.12 (and python on
// Windows) that is 3.12 or newer. A bare python3 is often older (macOS's own is 3.9) while Homebrew's python3.12 sits beside it,
// so agents prefixed a PATH to every command by hand. Run directly, it runs that Python with its arguments:
//
//   node scripts/python.mjs -B scripts/module-compat.py --json
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

/** The interpreters tried, in order. */
export const pythonCandidates = (env = process.env, platform = process.platform) =>
  [env.MODWERK_PYTHON, 'python3', 'python3.14', 'python3.13', 'python3.12', ...(platform === 'win32' ? ['python'] : [])].filter(Boolean)

/** What `command` is: its version ("3.12.4"), or why it did not run. */
export function probePython(command) {
  const probe = spawnSync(command, ['-c', 'import sys; print("%d.%d.%d" % sys.version_info[:3])'], { encoding: 'utf8' })
  return { command, version: probe.stdout?.trim() || null, error: probe.error?.message ?? (probe.status ? (probe.stderr || '').trim().split('\n').pop() || 'exit ' + probe.status : null) }
}

const recent = ({ version, error }) => {
  const [major, minor] = (version ?? '').split('.').map(Number)
  return !error && (major > 3 || (major === 3 && minor >= 12))
}

/** The first candidate that is Python 3.12 or newer (null when none is), and every one tried. */
export function findPython({ env = process.env, platform = process.platform, probe = probePython } = {}) {
  const tried = []
  for (const command of pythonCandidates(env, platform)) {
    tried.push(probe(command))
    if (recent(tried.at(-1))) return { command, tried }
  }
  return { command: null, tried }
}

/** Why no Python will do, naming each one tried and what it was. */
export const pythonRefusal = tried => 'Modwerk\'s checks and tools need Python 3.12 or newer, and none was found: '
  + tried.map(({ command, version, error }) => error ? `${command} did not run (${error})` : `${command} is ${version || 'an unknown version'}`).join(', ')
  + '. Install Python 3.12+ (on macOS: brew install python@3.12), or set MODWERK_PYTHON to one, then run this again.'

let found
/** The Python 3.12+ command, found once per process; throws pythonRefusal when there is none. */
export function pythonCommand() {
  found ??= findPython()
  if (!found.command) throw new Error(pythonRefusal(found.tried))
  return found.command
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let command
  try { command = pythonCommand() } catch (error) { console.error(error.message); process.exit(1) }
  // UTF-8 mode: Windows Python otherwise reads files in the ANSI code page (octabam's composition ledger opens module sources so).
  const run = spawnSync(command, process.argv.slice(2), { stdio: 'inherit', env: { PYTHONUTF8: '1', ...process.env } })
  if (run.error) console.error(run.error.message)
  process.exitCode = run.status ?? 1
}
