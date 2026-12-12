import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { AUDIO_STACK_FLAGS, checkAudioStack, deepest, fieldOffsets, loadAudioStack, parseCallgraph } from './elemod-audio-stack.mjs'

const node = (title, bytes, qualifier = 'static') => `node: { title: "${title}" label: "${title.split(':').pop()}\\nf.c:1:1\\n${bytes} bytes (${qualifier})" }\n`
const edge = (a, b) => `edge: { sourcename: "${a}" targetname: "${b}" label: "f.c:2:3" }\n`
const external = title => `node: { title: "${title}" label: "${title}\\nf.c:1:1" shape : ellipse }\n`

describe('audio stack: the call graph', () => {
  it('adds a frame, a return address and the deepest callee', () => {
    const g = parseCallgraph(node('run', 40) + node('f.c:small', 8) + node('f.c:big', 100) + external('base_fn') + edge('run', 'f.c:small') + edge('run', 'f.c:big') + edge('f.c:big', 'base_fn'))
    const r = deepest(g, 'run')
    expect(r.bytes).toBe(40 + 4 + 100 + 4)
    expect(r.chain).toEqual(['run 40 B', 'big 100 B'])
    expect(r.unknown).toEqual(['base_fn'])
  })
  it('never charges a call by name to another file\'s static of that name', () => {
    const g = parseCallgraph(node('run', 40) + external('copy_block') + edge('run', 'copy_block') + node('menu.c:copy_block', 1200))
    expect(deepest(g, 'run').bytes).toBe(40 + 4)
  })
  it('refuses recursion and a stack sized at run time', () => {
    expect(() => deepest(parseCallgraph(node('a', 8) + node('b', 8) + edge('a', 'b') + edge('b', 'a')), 'a')).toThrow(/recursion/)
    expect(() => deepest(parseCallgraph(node('a', 8, 'dynamic')), 'a')).toThrow(/run time/)
    expect(deepest(parseCallgraph(node('a', 8, 'dynamic,bounded')), 'a').bytes).toBe(8)
  })
})

// With the cross compiler (as CI's container has), a record's run with 1.8 KB of locals fails and a static buffer
// passes; the same code from a UI event is not checked.
let cross = true
try { execFileSync('m68k-elf-gcc', ['--version']) } catch { cross = false }
describe.skipIf(!cross)('audio stack: a compiled module', () => {
  const root = resolve(import.meta.dirname, '..')
  const config = loadAudioStack(root, 'analog-rytm-mkii')
  const cflags = ['-mcpu=54455', '-O2', '-ffreestanding', '-fno-builtin', '-nostdlib', '-fno-pic', '-fno-pie', '-fomit-frame-pointer', '-fno-asynchronous-unwind-tables', '-fno-unwind-tables']
  const works = []
  afterAll(() => { for (const w of works) rmSync(w, { recursive: true, force: true }) })
  const includes = ['-I', resolve(root, 'sdk/machines/analog-rytm-mkii/include')]
  const run = (tool, args) => execFileSync('m68k-elf-' + tool, args, { encoding: 'utf8' })
  // sources: one C body, or several; contribute: the records' relocations (default: my_fx).
  const build = (bodies, subscribe = [], relocs = [[0, 'abs32', 'sym:my_fx', 0]]) => {
    const work = mkdtempSync(resolve(tmpdir(), 'audio-stack-')); works.push(work)
    const objects = [bodies].flat().map((body, i) => {
      const asm = typeof body === 'object', object = resolve(work, i + '.o')
      const source = resolve(work, 'm' + i + (asm ? '.s' : '.c'))
      writeFileSync(source, asm ? body.asm : '#include "modwerk/fx.h"\n' + body)
      run('gcc', [...cflags, ...(asm ? [] : [...AUDIO_STACK_FLAGS, ...includes]), '-c', source, '-o', object])
      return { source, object, callgraph: resolve(work, i + '.ci'), c: !asm }
    })
    const offsets = fieldOffsets(config, { run, work, includes, cflags })
    const b = { subscribe, contribute: [{ to: 'mw_fx', relocs }] }
    return () => checkAudioStack({ config, offsets, build: b, objects, label: 'test' })
  }
  const fx = 'const struct mw_fx my_fx = { MW_FX_ABI, 1, 0, 0, 256, 0, "T", {{"A", 0, 0, 0}}, reset, render, 0 };\n'
  it('fails on large locals in render and names the fix', () => {
    const check = build('static void reset(int *w) { (void)w; }\nstatic void use(int *b);\n' +
      'static void render(const int *x, int *l, int *r, const unsigned char *p, int *w) { int buf[450]; for (int i = 0; i < 450; i++) buf[i] = x[i & 31]; use(buf); l[0] = r[0] = buf[7]; (void)p; (void)w; }\n' +
      'static void use(int *b) { b[1]++; }\n' + fx)
    expect(check).toThrow(/mw_fx my_fx.render runs in the audio interrupt .* static memory/)
  })
  it('passes the same work with a static buffer', () => {
    const check = build('static void reset(int *w) { (void)w; }\nstatic int buf[450];\n' +
      'static void render(const int *x, int *l, int *r, const unsigned char *p, int *w) { for (int i = 0; i < 450; i++) buf[i] = x[i & 31]; l[0] = r[0] = buf[7]; (void)p; (void)w; }\n' + fx)
    expect(check().map(r => r.what)).toEqual(['mw_fx my_fx.reset', 'mw_fx my_fx.render'])
  })
  it('checks an audio event handler, not a UI one', () => {
    const body = 'static void reset(int *w) { (void)w; }\nstatic void render(const int *x, int *l, int *r, const unsigned char *p, int *w) { (void)x; (void)l; (void)r; (void)p; (void)w; }\n' + fx +
      'void big(void) { volatile int a[600]; a[3] = 1; }\n'
    expect(build(body, [{ event: 'ev_render_out', fn: 'big' }])).toThrow(/ev_render_out big/)
    expect(build(body, [{ event: 'ev_tick', fn: 'big' }])().length).toBe(2)
  })
  const big = 'void big_render(const int *x, int *l, int *r, const unsigned char *p, int *w) { volatile int a[600]; a[3] = x[0]; l[0] = r[0] = a[3]; (void)p; (void)w; }\n'
  const small = 'void small_render(const int *x, int *l, int *r, const unsigned char *p, int *w) { l[0] = r[0] = x[0]; (void)p; (void)w; }\nvoid nop_reset(int *w) { (void)w; }\n'
  it('follows a record to a function in another source', () => {
    expect(build(['void nop_reset(int *w);\nvoid big_render(const int *x, int *l, int *r, const unsigned char *p, int *w);\nconst struct mw_fx my_fx = { MW_FX_ABI, 1, 0, 0, 256, 0, "T", {{"A", 0, 0, 0}}, nop_reset, big_render, 0 };\n',
      big + 'void nop_reset(int *w) { (void)w; }\n'])).toThrow(/my_fx.render .*big_render/)
  })
  it('finds a weak render and a static event handler', () => {
    const weak = '__attribute__((weak)) ' + big + 'static void nop(int *w) { (void)w; }\nconst struct mw_fx my_fx = { MW_FX_ABI, 1, 0, 0, 256, 0, "T", {{"A", 0, 0, 0}}, nop, big_render, 0 };\n'
    expect(build(weak)).toThrow(/my_fx.render/)
    const handler = small + 'const struct mw_fx my_fx = { MW_FX_ABI, 1, 0, 0, 256, 0, "T", {{"A", 0, 0, 0}}, nop_reset, small_render, 0 };\nstatic void blk(void) { volatile int a[600]; a[3] = 1; }\nvoid (*keep)(void) = blk;\n'
    expect(build(handler, [{ event: 'ev_render_out', fn: 'blk' }])).toThrow(/ev_render_out blk .* 2[0-9]{3} B/)
  })
  it('checks every record of a contributed array', () => {
    const two = small + big + 'const struct mw_fx fxs[2] = { { MW_FX_ABI, 1, 0, 0, 256, 0, "A", {{"A", 0, 0, 0}}, nop_reset, small_render, 0 }, { MW_FX_ABI, 2, 0, 0, 256, 0, "B", {{"A", 0, 0, 0}}, nop_reset, big_render, 0 } };\n'
    expect(build(two, [], [[0, 'abs32', 'sym:fxs', 0]])().length).toBe(2)
    expect(build(two, [], [[0, 'abs32', 'sym:fxs', 0], [0, 'abs32', 'sym:fxs', 100]])).toThrow(/fxs\+100.render/)
  })
  it('binds a call to the definition the linker picks, not another file\'s static of that name', () => {
    const audio = 'void copy_block(int *d);\nstatic void nop(int *w) { (void)w; }\nstatic void render(const int *x, int *l, int *r, const unsigned char *p, int *w) { copy_block(l); r[0] = x[0]; (void)p; (void)w; }\n' +
      'const struct mw_fx my_fx = { MW_FX_ABI, 1, 0, 0, 256, 0, "T", {{"A", 0, 0, 0}}, nop, render, 0 };\n'
    const menu = 'static void copy_block(int *d) { volatile int a[300]; a[3] = d[0]; d[1] = a[3]; }\nvoid menu_open(int *d) { copy_block(d); }\n'
    const asm = { asm: '\t.text\n\t.globl copy_block\ncopy_block:\n\trts\n' }
    expect(build([audio, menu, asm])().find(r => r.what.endsWith('.render')).bytes).toBeLessThan(64)
    expect(build([audio, menu])().find(r => r.what.endsWith('.render')).bytes).toBeLessThan(64)
    expect(build([audio, menu.replace('static void copy_block', '__attribute__((weak)) void copy_block')])).toThrow(/my_fx.render .*copy_block 1[0-9]{3} B/)
  })
  it('charges a routine written in assembly the C its source names', () => {
    const nop = 'static void reset(int *w) { (void)w; }\nstatic void render(const int *x, int *l, int *r, const unsigned char *p, int *w) { (void)x; (void)l; (void)r; (void)p; (void)w; }\n' + fx
    const work = 'void work(void) { volatile int a[600]; a[3] = 1; }\n'
    const entry = { asm: '\t.text\n\t.globl entry\nentry:\n\tjsr work\n\trts\n' }
    expect(build([nop + work, entry], [{ event: 'ev_render_out', fn: 'entry' }])).toThrow(/ev_render_out entry .*entry \(assembly\) -> work 2[0-9]{3} B/)
    expect(build([nop + work, entry], [{ event: 'ev_tick', fn: 'entry' }])().length).toBe(2)
    const record = 'void entry(const int *x, int *l, int *r, const unsigned char *p, int *w);\nstatic void reset(int *w) { (void)w; }\n' +
      'const struct mw_fx my_fx = { MW_FX_ABI, 1, 0, 0, 256, 0, "T", {{"A", 0, 0, 0}}, reset, entry, 0 };\n'
    expect(build([record + work, entry])).toThrow(/my_fx.render .*work 2[0-9]{3} B/)
    const through = 'void helper(void);\nstatic void reset(int *w) { (void)w; }\nstatic void render(const int *x, int *l, int *r, const unsigned char *p, int *w) { helper(); l[0] = r[0] = x[0]; (void)p; (void)w; }\n' + fx
    expect(build([through + work, { asm: '\t.text\n\t.globl helper\nhelper:\n\tjsr relay\n\trts\n' }, { asm: '\t.text\n\t.globl relay\nrelay:\n\tjsr work\n\trts\n' }])).toThrow(/my_fx.render .*helper \(assembly\) -> relay \(assembly\) -> work/)
    expect(build([through + work, { asm: '\t.text\n\t.globl helper\nhelper:\n\trts\n' }])().find(r => r.what.endsWith('.render')).unknown).toEqual(['helper'])
  })
  it('reads no recursion into a name an assembly source holds for another of its routines', () => {
    // render calls the source's helper; the same source's entry calls render. helper and entry share a section, so
    // either may reach the other without a relocation: render, helper and entry are one component, charged once
    const c = 'void helper(void);\nstatic void reset(int *w) { (void)w; }\nvoid render(const int *x, int *l, int *r, const unsigned char *p, int *w) { volatile int a[40]; a[3] = x[0]; helper(); l[0] = r[0] = a[3]; (void)p; (void)w; }\n' + fx +
      'void other(void) { volatile int a[20]; a[1] = 1; helper(); }\n'
    const s = { asm: '\t.text\n\t.globl helper\n\t.globl entry\nhelper:\n\trts\nentry:\n\tjsr render\n\trts\n' }
    const results = build([c, s], [{ event: 'ev_render_out', fn: 'other' }, { event: 'ev_render_out', fn: 'entry' }])()
    const bytes = what => results.find(r => r.what.endsWith(what)).bytes
    expect(bytes('.render')).toBeGreaterThanOrEqual(160)
    expect(bytes('.render')).toBeLessThan(200)
    expect(bytes(' entry')).toBe(bytes('.render'))
    expect(bytes(' other')).toBeGreaterThanOrEqual(80 + 4 + bytes('.render'))
  })
  const reset = 'static void reset(int *w) { (void)w; }\n'
  const calling = callee => reset + 'void ' + callee + '(void);\nstatic void render(const int *x, int *l, int *r, const unsigned char *p, int *w) { ' + callee + '(); l[0] = r[0] = x[0]; (void)p; (void)w; }\n' + fx
  const work = '__attribute__((noinline)) void work(void) { volatile int a[600]; a[3] = 1; }\n'
  it('reads no recursion into a cycle through assembly that a C function enters twice', () => {
    // render -> voice -> helper; helper's source also holds entry, which calls render; other -> voice
    const c = 'void helper(void);\n__attribute__((noinline)) void voice(void) { volatile int a[30]; a[1] = 1; helper(); }\n' + reset +
      'void render(const int *x, int *l, int *r, const unsigned char *p, int *w) { volatile int a[40]; a[3] = x[0]; voice(); l[0] = r[0] = a[3]; (void)p; (void)w; }\n' + fx +
      'void other(void) { volatile int a[20]; a[1] = 1; voice(); }\n'
    const s = { asm: '\t.text\n\t.globl helper\n\t.globl entry\nhelper:\n\trts\nentry:\n\tjsr render\n\trts\n' }
    const results = build([c, s], [{ event: 'ev_render_out', fn: 'other' }])()
    const bytes = what => results.find(r => r.what.endsWith(what)).bytes
    expect(bytes('.render')).toBeGreaterThanOrEqual(160 + 4 + 120 + 4 + 4)
    expect(bytes(' other')).toBeGreaterThanOrEqual(80 + 4 + bytes('.render'))
  })
  it('lets a C definition win over a weak one in assembly', () => {
    expect(build([calling('work') + work, { asm: '\t.text\n\t.weak work\nwork:\n\trts\n' }])).toThrow(/my_fx.render .*work 2[0-9]{3} B/)
  })
  it('binds a call from assembly to a global definition, not to a C static of the name', () => {
    const relay = { asm: '\t.text\n\t.globl relay\nrelay:\n\tjsr work\n\trts\n' }
    const c = calling('helper') + work + 'static void relay(void) { volatile int a[2]; a[1] = 1; }\nvoid (*keep)(void) = relay;\n'
    expect(build([c, { asm: '\t.text\n\t.globl helper\nhelper:\n\tjsr relay\n\trts\n' }, relay])).toThrow(/my_fx.render .*helper \(assembly\) -> relay \(assembly\) -> work 2[0-9]{3} B/)
  })
  it('binds a call to the strong definition in assembly, not a weak one before or after it', () => {
    const strong = { asm: '\t.text\n\t.globl helper\nhelper:\n\tjsr work\n\trts\n' }, weak = { asm: '\t.text\n\t.weak helper\nhelper:\n\trts\n' }
    expect(build([calling('helper') + work, strong, weak])).toThrow(/my_fx.render .*helper \(assembly\) -> work 2[0-9]{3} B/)
    expect(build([calling('helper') + work, weak, strong])).toThrow(/my_fx.render .*helper \(assembly\) -> work 2[0-9]{3} B/)
  })
  it('binds a call to the first weak definition when none is strong, as the linker keeps the first', () => {
    const heavy = { asm: '\t.text\n\t.weak helper\nhelper:\n\tjsr work\n\trts\n' }, light = { asm: '\t.text\n\t.weak helper\nhelper:\n\trts\n' }
    expect(build([calling('helper') + work, heavy, light])).toThrow(/my_fx.render .*helper \(assembly\) -> work 2[0-9]{3} B/)
    expect(build([calling('helper') + work, light, heavy])().find(r => r.what.endsWith('.render')).bytes).toBeLessThan(64)
  })
  it('reads a name nothing in the module defines as the base\'s, even when two C files have a static of it', () => {
    const statics = ['static void base_fn(void) { volatile int a[2]; a[1] = 1; }\nvoid (*keep_a)(void) = base_fn;\n', 'static void base_fn(void) { volatile int a[2]; a[1] = 2; }\nvoid (*keep_b)(void) = base_fn;\n']
    const results = build([calling('entry'), ...statics, { asm: '\t.text\n\t.globl entry\nentry:\n\tjsr base_fn\n\trts\n' }])()
    expect(results.find(r => r.what.endsWith('.render')).unknown).toEqual(['entry', 'base_fn'])
    // base data the assembly reads, or a base routine whose address it takes, is not listed as a call
    const reads = { asm: '\t.text\n\t.globl entry\nentry:\n\tmovea.l #base_data,%a1\n\tlea base_cb,%a0\n\tjsr base_fn\n\trts\n' }
    expect(build([calling('entry'), reads])().find(r => r.what.endsWith('.render')).unknown).toEqual(['entry', 'base_fn'])
  })
  it('follows a call the assembler resolved within a section, and an assembly-local routine', () => {
    // bsr to a label in the same section leaves no relocation
    const s = { asm: '\t.text\n\t.globl entry\nentry:\n\tbsr inner\n\trts\n\t.type inner,@function\ninner:\n\tjsr work\n\trts\n' }
    expect(build([calling('entry') + work, s])).toThrow(/my_fx.render .*entry \(assembly\), inner \(assembly\)\} -> work 2[0-9]{3} B.*charged together/)
    expect(build([calling('entry') + work, { asm: '\t.text\n\t.globl entry\nentry:\n\tjsr work\n\trts\n' }])).not.toThrow(/charged together/)
    // code before a section's first routine, reached the same way or from another section
    const before = { asm: '\t.text\ninner:\n\tjsr work\n\trts\n\t.globl entry\nentry:\n\tbsr inner\n\trts\n' }
    expect(build([calling('entry') + work, before])).toThrow(/my_fx.render .*\.text\+0 \(assembly\).* -> work 2[0-9]{3} B/)
    const far = { asm: '\t.text\n\t.globl entry\nentry:\n\tjsr far\n\trts\n\t.section .run,"ax"\nfar:\n\tjsr work\n\trts\n' }
    expect(build([calling('entry') + work, far])).toThrow(/my_fx.render .*entry \(assembly\) -> \.run\+0 \(assembly\) -> work 2[0-9]{3} B/)
    // a record in assembly whose render is a routine local to its source
    const work_dir = mkdtempSync(resolve(tmpdir(), 'audio-stack-')); works.push(work_dir)
    const at = fieldOffsets(config, { run, work: work_dir, includes, cflags }).mw_fx
    const record = { asm: '\t.data\n\t.globl my_fx\nmy_fx:\n\t.org ' + at.reset + '\n\t.long lreset\n\t.org ' + at.render + '\n\t.long lrender\n' +
      '\t.section .run,"ax"\n\t.type lreset,@function\nlreset:\n\trts\n\t.text\n\t.type lrender,@function\nlrender:\n\tjsr work\n\trts\n' }
    expect(build([work, record])).toThrow(/my_fx.render .*lrender \(assembly\) -> work 2[0-9]{3} B/)
  })
  it('refuses a cycle of C functions inside a component that also holds assembly', () => {
    // f calls the assembly a, then g; a calls g; g calls f: the walk meets f again through a, and f -> g -> f is
    // only seen by looking at the C inside the component
    const c = 'void a(void);\nvoid g(void);\n__attribute__((noinline)) void f(void) { volatile int x[4]; x[1] = 1; a(); g(); }\n__attribute__((noinline)) void g(void) { volatile int x[4]; x[1] = 2; f(); }\n'
    const a = { asm: '\t.text\n\t.globl a\na:\n\tjsr g\n\trts\n' }
    expect(build([calling('f') + c, a], [{ event: 'ev_render_out', fn: 'f' }])).toThrow(/recursion in audio code: f -> g -> f/)
  })
  it('charges a cycle through assembly the sum of its C frames, the same from every member', () => {
    // a calls c1 and c2, which both call a: no path may hold both frames, unless a is re-entered
    const c = (n, bytes) => 'void a(void);\n__attribute__((noinline)) void ' + n + '(void) { volatile int x[' + bytes / 4 + ']; x[1] = 1; a(); }\n'
    const a = { asm: '\t.text\n\t.globl a\na:\n\tjsr c1\n\tjsr c2\n\trts\n' }
    const events = [{ event: 'ev_render_out', fn: 'a' }, { event: 'ev_render_out', fn: 'c1' }]
    const results = build([calling('c1') + c('c1', 120) + c('c2', 120), a], events)()
    const bytes = what => results.find(r => r.what.endsWith(what)).bytes
    expect(bytes(' a')).toBeGreaterThanOrEqual(120 + 120 + 8)
    expect(bytes(' c1')).toBe(bytes(' a'))
    expect(bytes('.render')).toBe(4 + bytes(' a'))
    expect(build([calling('c1') + c('c1', 300) + c('c2', 300), a], events)).toThrow(/ev_render_out a .*\{a \(assembly\), c1 3[0-9]{2} B, c2 3[0-9]{2} B\}/)
  })
  it('takes linear time over assembly routines that name each other', () => {
    const names = Array.from({ length: 12 }, (_, i) => 'r' + i)
    const routines = names.map(n => ({ asm: '\t.text\n\t.globl ' + n + '\n' + n + ':\n' + names.filter(m => m !== n).map(m => '\tjsr ' + m + '\n').join('') + '\tjsr f0\n\trts\n' }))
    const fs = Array.from({ length: 200 }, (_, i) => 'f' + i)
    const c = calling('r0') + fs.map(f => 'void ' + f + '(void);\n').join('') +
      'void f0(void) { ' + fs.slice(1).map(f => f + '(); ').join('') + '}\n' + fs.slice(1).map((f, i) => '__attribute__((noinline)) void ' + f + '(void) { volatile int a[' + (1 + i % 9) + ']; a[0] = 1; }\n').join('')
    const check = build([c, ...routines])
    const started = performance.now()
    expect(check().find(r => r.what.endsWith('.render')).bytes).toBeGreaterThan(36)
    expect(performance.now() - started).toBeLessThan(2000)
  })
  it('takes linear time over thousands of routines in one section', () => {
    // 12,000 routines joined in one ring, 60,000 calls into the base (the walk keeps its own stack)
    const routines = Array.from({ length: 12000 }, (_, i) => '\t.globl r' + i + '\nr' + i + ':\n' + [0, 1, 2, 3, 4].map(k => '\tjsr base_' + (i * 5 + k) % 997 + '\n').join('') + '\trts\n')
    const check = build([calling('r0'), { asm: '\t.text\n' + routines.join('') }])
    const started = performance.now()
    // each routine of the ring is charged a return address: 4 B x 11,999, one call into the base, render's own
    expect(check).toThrow(/my_fx.render .* needs 48004 B .*charged together/)
    expect(performance.now() - started).toBeLessThan(2000)
  })
})
