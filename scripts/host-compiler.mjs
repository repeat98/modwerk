// SPDX-License-Identifier: GPL-3.0-or-later
// The host C tests find their compiler as `cc` on PATH (shutil.which('cc')) and skip with "host C compiler unavailable" when
// there is none. On Windows, MSYS2's MinGW gcc installs a cc.exe in C:\msys64\<environment>\bin, but its installer leaves PATH
// alone: every host C test then skipped, and the run printed "OK (skipped=N)", which reads as a pass (Threshold Slices, 15 December
// 2026). sdk:check and module:doctor put that folder on their tests' PATH, and say so; with no compiler at all they say what to install.
import { existsSync } from 'node:fs'
import { win32 } from 'node:path'

// Only Windows is looked at, so its own path rules, whatever the host (the tests run on Linux too).
const { delimiter, join } = win32

/** MSYS2's standard GCC folders, in the order tried. */
export const MSYS2_BINS = ['mingw64', 'ucrt64', 'clang64'].map(environment => join('C:\\msys64', environment, 'bin'))

/** The name `env` gives PATH (Windows keeps "Path"), so an override replaces it instead of adding a second one. */
export const pathKey = env => Object.keys(env).find(key => key.toUpperCase() === 'PATH') ?? 'PATH'

/** What the host C tests' environment adds on Windows: { env, note }. `env` puts MSYS2's cc on PATH when PATH has none; `note`
 * says so, or that no host C compiler was found and the host C tests will skip. Elsewhere, and when PATH has a cc, nothing. */
export function hostCompilerEnv({ platform = process.platform, env = process.env, exists = existsSync, bins = MSYS2_BINS } = {}) {
  if (platform !== 'win32') return { env: {} }
  const key = pathKey(env), path = env[key] ?? ''
  const hasCc = dir => exists(join(dir, 'cc.exe'))
  if (path.split(delimiter).filter(Boolean).some(hasCc)) return { env: {} }
  const bin = bins.find(hasCc)
  if (bin) return { env: { [key]: bin + delimiter + path }, note: `Host C tests: no cc on PATH, so they use MSYS2's in ${bin} (add it to PATH to run them by hand too).` }
  return { env: {}, note: 'Host C tests: no cc on PATH and no MSYS2 GCC in ' + bins.join(', ') + ', so every host C test skips ("host C compiler unavailable"). Install MSYS2 and its GCC (pacman -S mingw-w64-x86_64-gcc), or put a cc on PATH, then run this again.' }
}
