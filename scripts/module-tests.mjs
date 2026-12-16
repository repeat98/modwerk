// SPDX-License-Identifier: GPL-3.0-or-later
// A module's host tests: every test_*.py file in its folder, at any depth. A host test needs no firmware, no unit and no emulator,
// runs with no arguments from the checkout root (python3 -B FILE), and skips with unittest.skipUnless when a tool it needs is
// missing. Scripts that drive an emulator or a unit take another name, such as emulator_test.py. sdk:check runs every listed
// module's host tests on each pull request, so a change to the shared SDK that breaks one fails itself; module:doctor runs the
// module's own, a draft's too (docs/ADD_A_MODULE.md, Host tests).
import { spawnSync } from 'node:child_process'
import { pythonCommand } from './python.mjs'
import { existsSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { moduleFolders } from './machine-folders.mjs'
import { skipsOf, toolchainSkip } from './sdk-skips.mjs'
import { hostCompilerEnv } from './host-compiler.mjs'


/** The host tests under `folder` (relative to `root`), as paths relative to `root`, sorted. */
export function moduleTestFiles(root, folder) {
  const found = [], walk = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === '__pycache__' || entry.name === 'node_modules') continue
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (/^test_.*\.py$/.test(entry.name)) found.push(relative(root, path).split('\\').join('/'))
    }
  }
  if (existsSync(join(root, folder))) walk(join(root, folder))
  return found.sort()
}

/** Every listed module's host tests, on every machine with a module folder (drafts are left to module:doctor). */
export function listedModuleTests(root) {
  return moduleFolders().flatMap(machine => {
    const modules = join(root, 'sdk', machine, 'modules')
    if (!existsSync(modules)) return []
    return readdirSync(modules, { withFileTypes: true }).filter(entry => entry.isDirectory() && !entry.name.startsWith('_'))
      .flatMap(entry => moduleTestFiles(root, `sdk/${machine}/modules/${entry.name}`))
  })
}

/** How to run one host test, for sdk:check's job list and for runModuleTests. */
export const moduleTestCommand = file => ({ command: pythonCommand(), args: ['-X', 'utf8', '-B', file, '-v'], env: { PYTHONDONTWRITEBYTECODE: '1', PYTHONUTF8: '1' } })

/** Run `files` one after another: { file, ok, detail, skips }, `detail` the last lines of a failure's output, `skips` the skip reasons. */
export function runModuleTests(root, files, timeout = 120_000) {
  // On Windows, MSYS2's cc when PATH has none (scripts/host-compiler.mjs), so a module's C tests run instead of skipping.
  const compiler = hostCompilerEnv().env
  return files.map(file => {
    const { command, args, env } = moduleTestCommand(file)
    const run = spawnSync(command, args, { cwd: root, encoding: 'utf8', timeout, env: { ...process.env, ...compiler, ...env } })
    const output = ((run.stdout ?? '') + (run.stderr ?? '')).trim().split('\n').filter(Boolean)
    // The exception or compiler error says the most; unittest's closing FAILED line says the least.
    const why = run.error ? run.error.message : output.findLast(line => /^\s*\w*(Error|Exception)\b|error:/.test(line)) ?? output.findLast(line => /^FAIL:/.test(line)) ?? output.at(-1) ?? 'exit ' + run.status
    return { file, ok: run.status === 0, detail: run.status === 0 ? '' : why.trim().slice(0, 200), skips: skipsOf((run.stdout ?? '') + (run.stderr ?? '')) }
  })
}

/** module:doctor's line on a DSP module's gates and uninitialised state (sdk/octatrack/tools/dsp_gate.py, two seeds): does a gate
 * render with the state filled from two seeds, or say in its Gates(two_seeds_waiver=...) why not. `sources`: [name, text] of its .py
 * files. Informational: modules listed before the check need not have it. */
export function stateSeedsLine(sources) {
  const ran = sources.filter(([, text]) => /\.two_seeds\(/.test(text)).map(([name]) => name)
  const waived = sources.map(([, text]) => /two_seeds_waiver\s*=\s*(['"])(.+?)\1/.exec(text)?.[2]).find(Boolean)
  if (ran.length) return { state: 'ok', detail: ran.join(', ') + ' renders with the state filled from two seeds' }
  if (waived) return { state: 'info', detail: 'two-seed state check waived: ' + waived }
  return { state: 'info', detail: 'no gate renders with the state filled from two seeds, so a word read before it is written goes unseen: gate.two_seeds(...) in verify.py (sdk/templates/dsp-port/verify.py), or Gates(..., two_seeds_waiver="why")' }
}

/** module:doctor's line for passing host tests: a skip is counted and named, and a skip for anything but a missing toolchain is not a plain pass. */
export function passedTestsLine(results) {
  const skips = results.flatMap(result => result.skips ?? []), files = results.length + ' test_*.py file' + (results.length === 1 ? '' : 's')
  if (!skips.length) return { state: 'ok', detail: files + ' pass, none skipped' }
  const reasons = [...new Set(skips)], shown = reasons.slice(0, 3).join('; ') + (reasons.length > 3 ? '; and ' + (reasons.length - 3) + ' more' : '')
  return { state: skips.every(toolchainSkip) ? 'ok' : 'info', detail: files + ' pass, ' + skips.length + ' test' + (skips.length === 1 ? '' : 's') + ' skipped: ' + shown }
}
