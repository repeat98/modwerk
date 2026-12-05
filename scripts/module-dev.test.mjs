import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { pythonCommand } from './python.mjs'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const dev = (...args) => spawnSync(process.execPath, ['scripts/module-dev.mjs', ...args], { cwd: root, encoding: 'utf8', timeout: 120_000 })
const python = pythonCommand()
// The builds need what CI's quick check does not install: Elekloader's checkout (npm run upstream:tools) and Octabam's dsp_asm.
const upstream = join(homedir(), '.cache/modwerk-upstream')
const tools = existsSync(join(upstream, 'elekloader/elekloader')) && existsSync(process.env.ELEKLOADER_DSP_ASM ?? join(upstream, 'octabam/vendor/dsp56300/build/source/dsp_host/dsp_asm'))
const published = id => JSON.parse(readFileSync(join(root, 'src/engine/assets/octatrack-module-packages.json'), 'utf8')).packages.find(row => row.id === id)

describe('module:dev', () => {
  it('refuses a missing or malformed id, and a draft that shadows a listed module, before it stages or builds anything', () => {
    expect(dev().status).toBe(2)
    expect(dev('../escape').status).toBe(2)
    const missing = dev('no-such-module', '--build-only')
    expect(missing.status).toBe(2)
    expect(missing.stderr).toContain('npm run module:new')
    // recorder-loop-fix is listed, and its next version is a draft: staging the draft would hide the listed folder.
    const both = dev('recorder-loop-fix', '--build-only')
    expect(both.status).toBe(2)
    expect(both.stderr).toContain('--listed')
  })

  // A listed DSP effect built by module:dev is the package the site ships, byte for byte: same builder, figures and page.
  it.skipIf(!tools)('builds a listed effect exactly as the site publishes it', () => {
    const out = mkdtempSync(join(tmpdir(), 'modwerk-dev-test.'))
    try {
      const file = join(out, 'miniverb.mwrm'), result = dev('miniverb', '--build-only', '--out', file)
      expect(result.status, result.stderr).toBe(0)
      expect(readFileSync(file).equals(readFileSync(join(root, 'public', published('miniverb').path)))).toBe(true)
    } finally { rmSync(out, { recursive: true, force: true }) }
  }, 120_000)

  // A draft has no committed page recipe, so module-dev-package.py derives one from its manifest. Derived for listed effects, it must
  // equal their committed recipes, and its packing must equal build.py's.
  it.skipIf(!tools)('derives and packs an effect page exactly as the catalogue build and build.py do', () => {
    for (const id of ['airwindows-chorus', 'miniverb', 'everb', 'lofi2', 'euclid', 'tapeecho', 'tapehead']) {
      const result = spawnSync(python, ['-B', 'scripts/module-dev-package.py', id, '-o', '/dev/null', '--check-page', id], { cwd: root, encoding: 'utf8' })
      expect(result.stdout.trim().split('\n').at(-1), id + ': ' + result.stderr).toBe('packing identical recipe identical')
    }
  }, 120_000)

  // A listed effect whose manifest grew a control keeps its old committed recipe until the release rebuilds the assets: module:dev
  // must see that and build with the manifest's page (Midiverb 0.2.0: PROG 59 -> 102 values stopped at 58 on a unit).
  it('tells a stale committed page recipe from a current one', () => {
    const code = [
      'import importlib.util',
      "spec = importlib.util.spec_from_file_location('dev', 'scripts/module-dev-package.py')",
      'dev = importlib.util.module_from_spec(spec); spec.loader.exec_module(dev)',
      "page = dict(donor=1, integers=[dict(offset=0x9a, width=4, value=59)], strings=[dict(offset=22, width=6, value='PROG')], formatters=[])",
      'grown = dict(page, integers=[dict(offset=0x9a, width=4, value=102)])',
      'print(dev.recipe_matches(page, page), dev.recipe_matches(grown, page))',
    ].join('\n')
    const result = spawnSync(python, ['-B', '-c', code], { cwd: root, encoding: 'utf8' })
    expect(result.stdout.trim(), result.stderr).toBe('True False')
  })

  // A draft on a donor no listed effect clones yet: its guard, hashed on the developer's own OS, is added to the build script by hand
  // (module-list.mjs's refusal says so), and module:dev must find it there before the release regenerates the committed recipes.
  it('finds a donor hash in the committed recipes or in a guard added to the build script by hand', () => {
    const code = [
      'import importlib.util, json',
      "spec = importlib.util.spec_from_file_location('dev', 'scripts/module-dev-package.py')",
      'dev = importlib.util.module_from_spec(spec); spec.loader.exec_module(dev)',
      "recipes = json.dumps(dict(recipes=[dict(donorAddress=0x400d58f0, donorSha256='a' * 64)]))",
      "build = \"descriptor_guards.append(dict(id='x', key='X', author='y',\\n    fxId=0x1e, donorAddress=0x400d543a,\\n    donorSha256='\" + 'b' * 64 + \"',\\n    fx2Slot=0x400d6054))\"",
      'known = dev.donor_hashes(recipes, build)',
      "print(known[0x400d58f0] == 'a' * 64, known[0x400d543a] == 'b' * 64, 0x400d5000 in known)",
    ].join('\n')
    const result = spawnSync(python, ['-B', '-c', code], { cwd: root, encoding: 'utf8' })
    expect(result.stdout.trim(), result.stderr).toBe('True True False')
  })
})
