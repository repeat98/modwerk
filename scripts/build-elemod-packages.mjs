// SPDX-License-Identifier: GPL-3.0-or-later
// Run inside the source-only container. The output is a recipe; stock-dependent
// patches and FAST AUDIO fixups are materialized by the local browser engine.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { rmSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseMachineProfile } from '../src/devices/machine-contract.ts'
import { parseModwerkModule, parseElemodBuild } from '../src/catalog/module-contract-v3.ts'
import { resolveModuleFile } from '../src/catalog/module-folder.ts'
import { LINK_DEVICES, parseElemod } from '../src/engine/elektron/elemod.ts'
import { assembleSharc } from '../src/engine/elektron/sharc-asm.ts'
import { elfToElemod } from './elemod-elf.mjs'
import { loadElemodDependencies } from './elemod-dependencies.mjs'
import { validateCompilerFlags } from './elemod-compiler-flags.mjs'
import { buildCoreProbes } from './build-elemod-cores.mjs'
import { AUDIO_STACK_FLAGS, checkAudioStack, fieldOffsets, loadAudioStack } from './elemod-audio-stack.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2), outputIndex = args.indexOf('--output'), commitIndex = args.indexOf('--source-commit')
if (outputIndex < 0 || !args[outputIndex + 1] || commitIndex < 0 || !/^[a-f0-9]{40}$/.test(args[commitIndex + 1] ?? '')) throw new Error('Usage: build-elemod-packages.mjs --output DIR --source-commit SHA')
const output = resolve(args[outputIndex + 1]), sourceCommit = args[commitIndex + 1]
const sha = value => createHash('sha256').update(value).digest('hex')
const cross = process.env.MODWERK_CROSS ?? 'm68k-elf-'
const run = (tool, args) => execFileSync(cross + tool, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
const json = async path => JSON.parse(await readFile(path, 'utf8'))
const machines = []
for (const item of await readdir(resolve(root, 'sdk/machines'), { withFileTypes: true })) if (item.isDirectory()) machines.push(parseMachineProfile(await json(resolve(root, 'sdk/machines', item.name, 'machine.json'))))
const compiler = { gcc: run('gcc', ['--version']).split('\n')[0], assembler: run('as', ['--version']).split('\n')[0], linker: run('ld', ['--version']).split('\n')[0], node: process.version }
const cflags = ['-mcpu=54455', '-O2', '-ffreestanding', '-fno-builtin', '-nostdlib', '-fno-pic', '-fno-pie', '-fomit-frame-pointer', '-fno-asynchronous-unwind-tables', '-fno-unwind-tables', '-Wall']
const ldScript = `SECTIONS {
.boot 0 : { *(.boot) }
.run 0 : { *(.run) *(.text) *(.text.*) *(.data) *(.data.*) *(.rodata) *(.rodata.*) *(.sdata) *(.sdata.*) }
.fast 0 : { *(.fast) }
.bss 0 : { *(.bss) *(.bss.*) *(.sbss) *(.sbss.*) *(COMMON) }
/DISCARD/ : { *(.comment) *(.note*) *(.gnu.attributes) }
}\n`
const includeDrafts = args.includes('--drafts')
const selection = args.flatMap((arg, i) => arg === '--module' ? [args[i + 1]] : [])
if (selection.some(id => !/^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/.test(id))) throw new Error('Expected --module machine:id')
const artifacts = [], found = new Set()
async function inventory(folder, prefix = '') {
  const sources = {}
  for (const entry of (await readdir(folder, { withFileTypes: true })).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    if (entry.name === '__pycache__' || entry.name === '.DS_Store') continue
    const path = prefix + entry.name
    if (entry.isSymbolicLink() || !entry.isFile() && !entry.isDirectory()) throw new Error('Only regular source files: ' + path)
    if (/\.(bin|syx|elemod|exe|dll|so|dylib|zip|img|hex|o|elf)$/i.test(path)) throw new Error('Binary input is prohibited: ' + path)
    if (entry.isDirectory()) Object.assign(sources, await inventory(resolve(folder, entry.name), path + '/'))
    else sources[path] = sha(await readFile(resolve(folder, entry.name)))
  }
  return sources
}
// This generated assembly is original glue, made solely from address metadata.
function fastStubs(derive) {
  const entries = [...new Set(derive.callSites.map(site => Number(site.target)))].sort((a, b) => a - b)
  const hex = n => n.toString(16).padStart(8, '0'), lo = Number(derive.block[0]), dst = Number(derive.sram[0])
  const lines = ['.section .run, "ax"', '.globl stub_tab, stub_count', '.equ stub_count, ' + entries.length]
  for (const address of entries) lines.push('.globl r_' + hex(address) + ', rp_' + hex(address), 'r_' + hex(address) + ': move.l rp_' + hex(address) + '.l, -(%sp)', 'rts')
  lines.push('.balign 4')
  for (const address of entries) lines.push('rp_' + hex(address) + ': .long 0x' + hex(address))
  lines.push('stub_tab:')
  for (const address of entries) lines.push('.long rp_' + hex(address) + ', 0x' + hex(address) + ', 0x' + hex(dst + address - lo))
  return lines.join('\n') + '\n'
}
await mkdir(output, { recursive: true })
// A stale successful inventory must never survive a failed rebuild. build-elemod-isolated.sh mounts a new, empty directory.
if ((await readdir(output)).length) throw new Error('The output directory must be empty: ' + output)
// Each build compiles in its own folder: two builds at once must never share object files.
const scratch = await mkdtemp(resolve(tmpdir(), 'modwerk-compile-'))
process.once('exit', () => rmSync(scratch, { recursive: true, force: true }))
for (const machine of machines.filter(item => item.sdk?.platform === 'elemod')) {
  const folderRoot = resolve(root, machine.sdk.modules)
  const roots = [folderRoot, ...(includeDrafts ? [resolve(folderRoot, '_submissions')] : [])]
  const listing = async moduleRoot => readdir(moduleRoot, { withFileTypes: true }).catch(error => { if (error.code === 'ENOENT' && moduleRoot !== folderRoot) return []; throw error })
  // A machine whose SDK has no module yet needs no linker profile; its first module, or with --drafts its first submission, brings one.
  if (!(await Promise.all(roots.map(listing))).flat().some(entry => entry.isDirectory() && !entry.name.startsWith('_'))) continue
  const device = LINK_DEVICES.find(item => item.machine === machine.id)
  if (!device) throw new Error('No linker profile for ' + machine.id)
  const audioStack = loadAudioStack(root, machine.id)
  let audioOffsets = null
  const dependencies = await loadElemodDependencies(root, machine)
  const inputs = [...dependencies.values()]
  for (const moduleRoot of roots) for (const entry of (await listing(moduleRoot)).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory() || entry.name.startsWith('_')) continue
    if (inputs.some(input => input.document.id === entry.name)) throw new Error('Module duplicates a dependency: ' + entry.name)
    // A chosen build needs only the chosen modules: another's manifest must not stop it.
    if (selection.length && !selection.includes(machine.id + ':' + entry.name)) continue
    const folder = resolve(moduleRoot, entry.name)
    const document = parseModwerkModule(await json(await resolveModuleFile(folder, 'modwerk.module.json')), machines)
    if (document.machine !== machine.id || document.id !== entry.name || document.exclusive) throw new Error('Expected a linkable module in its machine folder')
    const build = parseElemodBuild(await json(await resolveModuleFile(folder, document.platform.build)), document)
    inputs.push({ folder, document, build })
  }
  for (const { folder, document, build } of inputs) {
    const selectedId = machine.id + ':' + document.id
    if (selection.length && !selection.includes(selectedId)) continue
    found.add(selectedId)
    const sources = await inventory(folder), sourceTreeSha256 = sha(JSON.stringify(sources))
    for (const [release, port] of Object.entries(build.releases)) {
      const identity = device.releases.find(item => item.version === release)
      if (!identity) throw new Error('No stock identity for ' + machine.id + ' ' + release)
      const work = resolve(scratch, machine.id, document.id, release)
      await mkdir(work, { recursive: true })
      const defines = Object.entries({ ...build.defsym, ...port.defsym }).flatMap(([name, value]) => ['--defsym', name + '=' + value])
      const extraFlags = [...build.cflags, ...port.cflags]
      validateCompilerFlags(extraFlags)
      const inputs = []
      // The machine's shared SDK headers (the Rytm's elekloader store.h), after the module's own src/.
      const includes = ['-I', resolve(folder, 'src'), '-I', resolve(root, 'sdk/machines', machine.id, 'include')]
      for (const [index, source] of build.sources.entries()) {
        const path = await resolveModuleFile(folder, source), object = resolve(work, index + '.o')
        // The stack flags write .su and .ci files beside the object and leave the object itself unchanged.
        if (source.endsWith('.c')) run('gcc', [...cflags, ...extraFlags, ...(audioStack ? AUDIO_STACK_FLAGS : []), ...includes, '-c', path, '-o', object])
        else if (source.endsWith('.S')) run('gcc', [...cflags, ...extraFlags, '-Wa,-mcpu=54455', ...defines.filter((_, i) => i % 2).map(define => '-Wa,--defsym,' + define), ...includes, '-c', path, '-o', object])
        else run('as', ['-mcpu=54455', '-I', resolve(folder, 'src'), ...defines, '-o', object, path])
        inputs.push(object)
      }
      // GCC 16.2's late-combine miscompile: refuse any C object that steps a register its destination reuses.
      const compiled = inputs.filter((_, index) => build.sources[index].endsWith('.c'))
      if (compiled.length) {
        try { execFileSync('python3', ['-B', resolve(root, 'sdk/runtime/m68k_codegen.py'), '--objdump', cross + 'objdump', ...compiled], { stdio: 'inherit' }) }
        catch { throw new Error(selectedId + ' ' + release + ': see the ColdFire check above. fix: add -fno-late-combine-instructions to the module\'s build.json cflags') }
      }
      if (audioStack) {
        audioOffsets ??= fieldOffsets(audioStack, { run, work, includes: ['-I', resolve(root, 'sdk/machines', machine.id, 'include')], cflags })
        const objects = await Promise.all(build.sources.map(async (source, index) => ({ source: await resolveModuleFile(folder, source), object: resolve(work, index + '.o'), callgraph: resolve(work, index + '.ci'), c: source.endsWith('.c') })))
        const results = checkAudioStack({ config: audioStack, offsets: audioOffsets, build, objects, label: selectedId })
        if (process.env.MODWERK_AUDIO_STACK_REPORT) for (const r of results) console.log('audio stack ' + selectedId + ' ' + r.what + ': ' + r.bytes + ' B (' + r.chain.join(' -> ') + ')' + (r.unknown.length ? ' + not counted: ' + r.unknown.join(', ') : ''))
      }
      const generated = []
      if (build.derive) {
        if (build.derive.kind !== 'fast_audio') throw new Error('Unsupported local derivation: ' + build.derive.kind)
        if (!build.derive.releases.includes(release)) throw new Error('Missing local derivation port for ' + release)
        generated.push(fastStubs(build.derive))
      }
      if (Object.keys(build.strings).length) generated.push(Object.entries(build.strings).map(([name, value]) => '.section .run, "ax"\n.globl ' + name + '\n' + name + ': .asciz ' + JSON.stringify(value) + '\n.balign 2\n').join(''))
      for (const [index, text] of generated.entries()) {
        const path = resolve(work, 'generated-' + index + '.s'), object = path + '.o'
        await writeFile(path, text)
        run('as', ['-mcpu=54455', '-o', object, path]); inputs.push(object)
      }
      const script = resolve(work, 'mod.ld'), object = resolve(work, 'module.o')
      await writeFile(script, ldScript)
      run('ld', ['-r', '-d', '-T', script, '-o', object, ...inputs])
      const target = { device: device.key, product: device.name, os: release, syx_sha256: identity.syxSha256, section3_sha256: identity.mainSha256, section3_len: identity.mainLength }
      const module = elfToElemod(await readFile(object), document, build, target)
      const sites = port.sites
      for (const target of sites.flatMap(site => 'target' in site ? [site.target] : (site.relocs ?? []).map(reloc => reloc.target))) if (!Object.hasOwn(module.symbols, target) && !module.imports.includes(target)) module.imports.push(target)
      module.imports.sort()
      if (build.sharc) {
        // A Digitakt II module's sound-chip part (a machine's player or an effect's routines), assembled from its source; the
        // site composes it into section 7.
        if (machine.id !== 'digitakt-ii') throw new Error('Only Digitakt II modules carry a sound-chip part: ' + document.id)
        const program = assembleSharc(await readFile(await resolveModuleFile(folder, build.sharc.source), 'utf8'))
        const players = build.sharc.players.map(player => {
          const entry = program.symbols.get(player.entry)
          if (entry === undefined) throw new Error(document.id + ': no label ' + player.entry + ' in ' + build.sharc.source)
          return { type: player.type, entry }
        })
        const label = name => {
          const at = program.symbols.get(name)
          if (at === undefined) throw new Error(document.id + ': no label ' + name + ' in ' + build.sharc.source)
          return at
        }
        // An effect's routines for the base's effect slot (docs/verification/2026-11-25-digitakt-ii-fx-slot.md).
        const fx = build.sharc.fx && { ...(build.sharc.fx.listen ? { listen: label(build.sharc.fx.listen) } : {}),
          ...(build.sharc.fx.process ? { process: label(build.sharc.fx.process) } : {}), cost: build.sharc.fx.cost }
        module.build = { ...module.build, dt2_sharc: { version: 2, allocations: program.blocks.map(block => ({ address: block.address, data: Buffer.from(block.bytes).toString('base64'), code: block.code })), players, ...(fx ? { fx } : {}) } }
      }
      parseElemod(module)
      const plan = { schemaVersion: 1, machine: machine.id, id: document.id, version: document.version, release, module, sites, derive: build.derive,
        provenance: { sourceCommit, sourceTreeSha256, sources, compiler, cflags: [...cflags, ...extraFlags], generatedSha256: generated.map(sha), elfSha256: sha(await readFile(object)) } }
      const path = machine.id + '/' + document.id + '/' + release + '.json', bytes = JSON.stringify(plan, null, 2) + '\n'
      await mkdir(dirname(resolve(output, path)), { recursive: true }); await writeFile(resolve(output, path), bytes)
      artifacts.push({ machine: machine.id, id: document.id, version: document.version, release, path, sha256: sha(bytes), sourceTreeSha256 })
      console.log('Compiled ' + machine.id + '/' + document.id + ' OS ' + release + '; stock-dependent work stays local')
    }
  }
}
// Written last: a failed compilation never creates a complete package inventory.
if (selection.some(id => !found.has(id))) throw new Error('Selected module not found')
if (!selection.length) for (const stage of ['boot-probe', 'ui-hook-probe', 'event-hook-probe']) await buildCoreProbes({ root, output, scratch, sourceCommit, compiler, cflags, ldScript, run, stage })
await writeFile(resolve(output, 'elemod-build.json'), JSON.stringify({ schemaVersion: 1, sourceCommit, compiler, includesDrafts: includeDrafts, scope: selection.length ? 'selected-modules' : 'all-modules-and-core-probes', selection, artifacts }, null, 2) + '\n')
