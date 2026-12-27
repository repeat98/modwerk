// The vendored Selache toolchain (vendor/selache, docs/decisions/2026-12-10-vendored-selache.md), built once per pin.
//
//   node scripts/selache.mjs            build the tools if needed, print the folder they are in
//   node scripts/selache.mjs --check    exit 1 when they are not built for the current pin (builds nothing)
//
// cargo builds selcc, selas, seld, selsim and seldump from vendor/selache into a cache outside Git: MODWERK_SELACHE_CACHE,
// else node_modules/.cache/selache. The folder is named after the pin record's SHA-256, which covers every vendored
// file, so a new pin builds anew and an unchanged one is reused (CI may cache the folder by the same key). The vendored
// tree stays as pinned: cargo writes only into the cache. Needs Rust's cargo (rustup; GitHub's Ubuntu runners have it).
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const SELACHE_TOOLS = ['selcc', 'selas', 'seld', 'selsim', 'seldump']

/** The pin record of the vendored tree (sdk/imports/selache-<rev>.json): its path and the SHA-256 of its bytes. */
export function selachePin(base = root) {
  const records = readdirSync(join(base, 'sdk/imports')).filter(name => /^selache-[0-9a-f]+\.json$/.test(name))
  if (records.length !== 1) throw new Error('Expected one sdk/imports/selache-*.json pin record, found ' + records.length)
  const path = join(base, 'sdk/imports', records[0])
  return { path, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') }
}

/** The folder the tools of the current pin are built into, whether or not they are built yet. */
export function selacheBin(base = root) {
  const cache = process.env.MODWERK_SELACHE_CACHE || join(base, 'node_modules/.cache/selache')
  return join(cache, selachePin(base).sha256.slice(0, 16), 'bin')
}

const executable = tool => process.platform === 'win32' ? tool + '.exe' : tool
const built = bin => SELACHE_TOOLS.every(tool => existsSync(join(bin, executable(tool)))) && existsSync(join(bin, 'pin.sha256'))

/** The built tools (building them first when needed): { bin, selcc, selas, seld, selsim, seldump, libsel }. */
export function selacheTools(base = root, log = message => process.stderr.write(message + '\n')) {
  const bin = selacheBin(base), pin = selachePin(base)
  if (!built(bin)) {
    // Several package builds can start from an empty cache at the same time.
    // Give each process private intermediates and publish a complete directory atomically.
    mkdirSync(dirname(bin), { recursive: true })
    const work = mkdtempSync(join(dirname(bin), 'target-'))
    log('Building the vendored Selache tools (' + SELACHE_TOOLS.join(', ') + ') into ' + dirname(bin) + ' ...')
    try {
      execFileSync('cargo', ['build', '--release', '--locked', '--manifest-path', join(base, 'vendor/selache/Cargo.toml'),
        ...SELACHE_TOOLS.flatMap(tool => ['-p', tool])],
      { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, CARGO_TARGET_DIR: work } })
      const next = join(work, 'bin')
      mkdirSync(next)
      for (const tool of SELACHE_TOOLS) copyFileSync(join(work, 'release', executable(tool)), join(next, executable(tool)))
      writeFileSync(join(next, 'pin.sha256'), pin.sha256 + '\n')
      try { renameSync(next, bin) } catch (error) {
        if (!built(bin) || readFileSync(join(bin, 'pin.sha256'), 'utf8').trim() !== pin.sha256) throw error
      }
    } catch (error) {
      throw new Error('Could not build vendor/selache (' + error.message + ')', { cause: error })
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  }
  return { bin, ...Object.fromEntries(SELACHE_TOOLS.map(tool => [tool, join(bin, executable(tool))])), libsel: join(base, 'vendor/selache/libsel') }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.some(arg => arg !== '--check')) {
    console.error('Usage: node scripts/selache.mjs [--check]')
    process.exit(2)
  }
  if (args.includes('--check')) {
    const bin = selacheBin()
    if (!built(bin)) {
      console.error('The vendored Selache tools are not built for this pin: run node scripts/selache.mjs')
      process.exit(1)
    }
    console.log(bin)
  } else {
    try {
      console.log(selacheTools().bin)
    } catch (error) {
      console.error(error.message)
      process.exit(1)
    }
  }
}
