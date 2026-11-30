// SPDX-License-Identifier: Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
// sdk:check's ColdFire tests skip themselves when no m68k-elf-gcc is on PATH, which is how CI runs them. A computer where the
// compiler is found but part of its binutils is not (a folder of compiler shims ahead of the real toolchain) ran them all and
// failed about seven test files one by one, minutes into the check, each with a bare "No such file or directory:
// 'm68k-elf-readelf'". This says it once, before any job. A complete toolchain of another GCC than the reviewed 16 (a system
// m68k-elf-gcc 15 ahead of it) built every Octatrack package differently, and three test files failed minutes in with "The
// reviewed runtime recipe does not match the exact source/image inputs", naming neither the compiler nor the fix.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, join } from 'node:path'

/** Every m68k-elf tool the SDK suite, sdk/runtime/loader/build.py and the base builder start. */
export const M68K_TOOLS = ['gcc', 'as', 'ld', 'nm', 'objcopy', 'objdump', 'readelf']

const onPath = (tool, { env, exists, platform }) => (env.PATH ?? '').split(delimiter).filter(Boolean)
  .find(dir => exists(join(dir, tool)) || platform === 'win32' && exists(join(dir, tool + '.exe')))

/** The GCC that reviewed recipes and package hashes were made with; sdk/tests/test_m68k_codegen.py pins the same major. */
export const REVIEWED_GCC_MAJOR = '16'
const gccVersion = (compiler, env) => execFileSync(compiler, ['-dumpfullversion', '-dumpversion'], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 }).trim()

/** Null when the ColdFire tools are all on PATH or the compiler is not (those tests skip); else what is wrong and the fix. */
export function m68kToolchainProblem({ env = process.env, exists = existsSync, platform = process.platform, version = gccVersion } = {}) {
  const find = tool => onPath('m68k-elf-' + tool, { env, exists, platform })
  const compiler = find('gcc')
  if (!compiler) return null
  const missing = M68K_TOOLS.filter(tool => !find(tool)).map(tool => 'm68k-elf-' + tool)
  if (!missing.length) {
    const binary = join(compiler, 'm68k-elf-gcc' + (platform === 'win32' && !exists(join(compiler, 'm68k-elf-gcc')) ? '.exe' : ''))
    const found = (() => { try { return version(binary, env) } catch { return 'unknown' } })()
    if (found.split('.')[0] === REVIEWED_GCC_MAJOR) return null
    return `m68k-elf-gcc on PATH (${compiler}) is GCC ${found}, not the reviewed GCC ${REVIEWED_GCC_MAJOR}, so every Octatrack package it rebuilds would differ from its reviewed recipe ` +
      `("does not match the exact source/image inputs"). Put the folder of the reviewed GCC ${REVIEWED_GCC_MAJOR} m68k-elf toolchain first on PATH and run this again; ` +
      'without m68k-elf-gcc on PATH those tests skip, as they do in CI.'
  }
  return `m68k-elf-gcc is on PATH (${compiler}) but ${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} not, so every test that builds ColdFire code would fail. ` +
    'Put the folder of one complete m68k-elf toolchain (compiler and binutils) first on PATH and run this again; without m68k-elf-gcc on PATH those tests skip, as they do in CI.'
}
