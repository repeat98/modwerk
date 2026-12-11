// SPDX-License-Identifier: GPL-3.0-or-later
// The audio interrupt's stack: a machine whose audio interrupt runs on the stack of whichever task it arrived in
// (sdk/machines/<machine>/audio-stack.json) refuses a module whose audio code could need more than that machine's
// limit. The compiler writes each C object's frames and calls (-fstack-usage, -fcallgraph-info=su, which leave the
// object unchanged); this sums them from every entry the base calls in the audio interrupt: the handlers of the
// listed events, and the listed function fields of the records the module contributes to the listed tables.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readElemodElf } from './elemod-elf.mjs'

export const AUDIO_STACK_FLAGS = ['-fstack-usage', '-fcallgraph-info=su']
const RETURN_ADDRESS = 4                                 // a jsr's push on the 68k
const STT_FUNC = 2, STT_SECTION = 3

export function loadAudioStack(root, machineId) {
  const path = resolve(root, 'sdk/machines', machineId, 'audio-stack.json')
  if (!existsSync(path)) return null
  const config = JSON.parse(readFileSync(path, 'utf8'))
  if (!Number.isInteger(config.limit) || config.limit < 64 || !Array.isArray(config.events) || typeof config.tables !== 'object')
    throw new Error(path + ': expected {limit, events, tables}')
  return { ...config, path }
}

// The byte offset of each listed field in its record, measured by the compiler from the machine's own headers.
export function fieldOffsets(config, { run, work, includes, cflags }) {
  const fields = Object.entries(config.tables).flatMap(([table, t]) => t.fields.map(field => ({ table, struct: t.struct, field })))
  if (!fields.length) return {}
  const headers = [...new Set(Object.values(config.tables).map(t => t.header))]
  const source = resolve(work, 'audio-stack-offsets.c'), object = source + '.o'
  const text = ['#include <stddef.h>', ...headers.map(h => '#include "' + h + '"'),
    'const unsigned audio_stack_offsets[] = {', ...fields.map(f => '    offsetof(struct ' + f.struct + ', ' + f.field + '),'), '};', '']
  writeFileSync(source, text.join('\n'))
  run('gcc', [...cflags, ...includes, '-c', source, '-o', object])
  const elf = readElemodElf(readFileSync(object))
  const symbol = elf.symbols.find(s => s.name === 'audio_stack_offsets')
  const data = elf.sections[symbol.section].data
  const offsets = {}
  fields.forEach((f, i) => { (offsets[f.table] ??= {})[f.field] = data.readUInt32BE(symbol.value + 4 * i) })
  return offsets
}


// The call graph GCC writes (VCG): a node's title is "file:name" for a static function, "name" otherwise.
export function parseCallgraph(text, graph = { nodes: new Map(), edges: new Map() }) {
  for (const m of text.matchAll(/node: \{ title: "([^"]+)" label: "([^"]*)"/g)) {
    const [, title, label] = m, lines = label.split('\\n')
    const usage = lines.map(l => l.match(/^(\d+) bytes \(([a-z,]+)\)$/)).find(Boolean)
    if (usage) graph.nodes.set(title, { name: lines[0], bytes: Number(usage[1]), qualifier: usage[2] })
    else if (!graph.nodes.has(title)) graph.nodes.set(title, { name: lines[0], bytes: null, qualifier: 'external' })
  }
  for (const m of text.matchAll(/edge: \{ sourcename: "([^"]+)" targetname: "([^"]+)"/g)) {
    if (!graph.edges.has(m[1])) graph.edges.set(m[1], new Set())
    graph.edges.get(m[1]).add(m[2])
  }
  return graph
}

// The deepest stack from a function: its frame, then for each call a return address and the callee's deepest.
// A call by name binds as the linker binds it (graph.aliases, see linkerAliases): GCC titles a weak C definition
// with its file and the call with the name, and a call can land in the module's assembly; never in another file's
// static. A routine in the module's assembly (graph.assembly, see assemblyRoutines) has no frame the compiler
// knows: it is charged a return address per call and nothing for its own pushes (the result lists it as unknown).
// One walk per entry finds the strongly connected components (Tarjan) and charges each once, so the time is linear.
// A cycle made only of C functions is recursion and is refused. A cycle through assembly is not: the assembly's
// calls are what it may call, not what it does, so the component is charged the sum of its C frames plus a return
// address per member, then the deepest call out of it: no path that enters each member at most once needs more.
// A routine re-entered while it is still on the stack (real recursion through assembly) is not counted.
// The walk keeps its own stack (a module's assembly can be thousands of routines deep in one section's ring). A
// result whose deepest path passes through one section's joined routines says so (joined), for the refusal's hint.
export function deepest(graph, title) {
  const assembly = t => graph.assembly?.get(t)
  const bind = t => { const alias = graph.aliases?.get(t); return alias && alias !== t ? alias : t }
  const calls = t => [...assembly(t)?.calls ?? graph.edges.get(t) ?? []].map(bind)
  const name = t => assembly(t) ? assembly(t).name + ' (assembly)' : graph.nodes.get(t)?.name ?? t
  const frame = t => assembly(t) ? name(t) : name(t) + ' ' + graph.nodes.get(t).bytes + ' B'
  const recursion = cycle => new Error('recursion in audio code: ' + cycle.map(name).join(' -> '))
  const done = new Map(), index = new Map(), low = new Map(), openAt = new Map(), open = []
  // the path from the entry, where each of its nodes is on it, and how many of the first k are assembly
  const path = [], pathAt = new Map(), assemblyBefore = [0], frames = []
  const enter = t => {
    const node = graph.nodes.get(t)
    if (!assembly(t)) {
      if (!node || node.bytes === null) {
        // Outside this module (a base or stock routine, an indirect call): not counted here.
        done.set(t, { bytes: 0, chain: [], unknown: [node?.name ?? t] })
        return
      }
      if (node.qualifier === 'dynamic') throw new Error(node.name + ' sizes its stack at run time (a variable-length array or alloca): not allowed in audio code')
    }
    index.set(t, index.size); low.set(t, index.get(t)); openAt.set(t, open.length); open.push(t)
    pathAt.set(t, path.length); path.push(t); assemblyBefore.push(assemblyBefore.at(-1) + (assembly(t) ? 1 : 0))
    frames.push({ t, callees: calls(t), next: 0 })
  }
  const close = t => {
    const members = open.splice(openAt.get(t)), inside = new Set(members)
    if (members.length > 1) {
      const cycle = cycleIn(members.filter(m => !assembly(m)), m => calls(m).filter(c => inside.has(c) && !assembly(c)))
      if (cycle) throw recursion(cycle)
    }
    let best = { bytes: 0, chain: [] }
    const unknown = new Set(members.filter(assembly).map(m => assembly(m).name))
    for (const m of members) for (const callee of calls(m)) {
      if (inside.has(callee)) continue
      const below = done.get(callee)
      for (const u of below.unknown) unknown.add(u)
      if (RETURN_ADDRESS + below.bytes > best.bytes) best = below.joined ? { bytes: RETURN_ADDRESS + below.bytes, chain: below.chain, joined: true } : { bytes: RETURN_ADDRESS + below.bytes, chain: below.chain }
    }
    const own = members.reduce((sum, m) => sum + (assembly(m) ? 0 : graph.nodes.get(m).bytes), 0) + RETURN_ADDRESS * (members.length - 1)
    const joined = best.joined || members.some(m => assembly(m)?.joined) && members.length > 1
    const result = { bytes: own + best.bytes, chain: [members.length > 1 ? '{' + members.map(frame).join(', ') + '}' : frame(t), ...best.chain], unknown: [...unknown], ...(joined ? { joined } : {}) }
    for (const m of members) done.set(m, result)
  }
  enter(bind(title))
  while (frames.length) {
    const f = frames.at(-1)
    if (f.next < f.callees.length) {
      const callee = f.callees[f.next++]
      if (done.has(callee)) continue
      if (!index.has(callee)) { enter(callee); continue }
      if (pathAt.has(callee) && assemblyBefore.at(-1) === assemblyBefore[pathAt.get(callee)]) throw recursion([...path, callee])
      low.set(f.t, Math.min(low.get(f.t), low.get(callee)))
      continue
    }
    frames.pop(); path.pop(); pathAt.delete(f.t); assemblyBefore.pop()
    if (low.get(f.t) === index.get(f.t)) close(f.t)
    else low.set(frames.at(-1).t, Math.min(low.get(frames.at(-1).t), low.get(f.t)))
  }
  return done.get(bind(title))
}

// A cycle among these nodes, as a path that ends where it starts, or null.
function cycleIn(nodes, next) {
  const state = new Map()
  for (const start of nodes) {
    if (state.has(start)) continue
    const walk = [{ n: start, next: next(start), at: 0 }]
    state.set(start, 1)
    while (walk.length) {
      const w = walk.at(-1)
      if (w.at < w.next.length) {
        const m = w.next[w.at++]
        if (state.get(m) === 1) { const ns = walk.map(x => x.n); return [...ns.slice(ns.indexOf(m)), m] }
        if (!state.has(m)) { state.set(m, 1); walk.push({ n: m, next: next(m), at: 0 }) }
        continue
      }
      state.set(w.n, 2); walk.pop()
    }
  }
  return null
}

const STB_GLOBAL = 1, STB_WEAK = 2
const byName = s => s.bind === STB_GLOBAL || s.bind === STB_WEAK
const SHF_EXECINSTR = 4
// A section of an assembly source that holds code: one marked executable ("ax", as .text is). Data, tables and
// relocations in them are not followed: a call through a table is indirect, and is not counted, as in C.
const code = (o, section) => section !== 0 && section < 0xff00 && !!(o.elf.sections[section]?.flags & SHF_EXECINSTR)
// A symbol that starts a routine in an assembly source: in code, a global or weak definition or anything typed a
// function.
const startsRoutine = (o, s) => !!s.name && code(o, s.section) && s.type !== STT_SECTION && (byName(s) || s.type === STT_FUNC)
const defines = (o, name) => s => s.name === name && (o.c ? s.type === STT_FUNC && s.section !== 0 : startsRoutine(o, s))
// How the graph names a function: a C global by its name, a C static or weak with its source (as GCC titles them),
// every assembly routine with its source.
const titled = (o, name, own) => o.c ? { name, title: own ? o.source + ':' + name : name } : { name, title: o.source + ':' + name, assembly: true }

// Each name the module's objects define by name: the first object with a global definition of it as a function,
// the first with a weak one, and whether it is defined as data. Read once per set of objects.
const definitionsOf = new WeakMap()
function definitions(elves) {
  if (definitionsOf.has(elves)) return definitionsOf.get(elves)
  const names = new Map()
  for (const o of elves) for (const s of o.elf.symbols) {
    if (!byName(s) || s.section === 0) continue
    if (!names.has(s.name)) names.set(s.name, {})
    const d = names.get(s.name)
    if (!defines(o, s.name)(s)) d.data = true
    else if (s.bind === STB_GLOBAL) d.strong ??= o
    else d.weak ??= o
  }
  definitionsOf.set(elves, names)
  return names
}

// The definition a call by name links to: a global one, in any source; else the first weak one in the order the
// objects are linked (ld keeps the first); never a static.
function resolveGlobal(elves, name) {
  const d = definitions(elves).get(name)
  return d?.strong ? titled(d.strong, name, false) : d?.weak ? titled(d.weak, name, true) : null
}

// A function in this module's objects, as the graph titles it; { external } when no object defines it. With a
// source, that source's own (static or assembly-local) one. By name it binds as the linker does, and an entry the
// base calls by name may also be the only static of that name (an event handler).
function resolveFunction(elves, name, source) {
  const external = { name, title: name, external: true }
  if (source) {
    const o = elves.find(o => o.source === source && o.elf.symbols.some(defines(o, name)))
    return o ? titled(o, name, true) : external
  }
  const global = resolveGlobal(elves, name)
  if (global) return global
  const local = elves.filter(o => o.c && o.elf.symbols.some(defines(o, name)))
  if (local.length > 1) throw new Error('audio entry ' + name + ' is defined in more than one source; give it one definition')
  return local.length ? titled(local[0], name, true) : external
}

// Each name whose definition the linker picks is not titled by the name itself: a weak C definition no object
// defines strongly, or a definition in assembly. The call's title to the definition's.
function linkerAliases(elves) {
  const aliases = new Map()
  for (const o of elves) for (const s of o.elf.symbols)
    if (byName(s) && defines(o, s.name)(s) && !aliases.has(s.name)) {
      const r = resolveGlobal(elves, s.name)
      if (r.title !== s.name) aliases.set(s.name, r.title)
    }
  return aliases
}

// The module's assembly, routine by routine: each routine's title to its name and the titles it may call. Within a
// section, a relocation belongs to the routine that starts nearest before it; code before a section's first routine
// is a routine of its own, titled by the section. A relocation's target is the definition the linker binds its name
// to (a name nothing in the module defines is the base's), or, for one into this source's code, the routine that
// holds the address. The assembler resolves a call or branch to a label in the same section without a relocation,
// and a routine may fall through into the next one, so the routines of one section are joined in a ring: each may
// reach every other, and they are charged as one component.
// A relocation in the operand of a call or jump (jsr, jmp, bsr, bra, a branch), read from the word before it.
function inCall(o, section, offset) {
  const data = o.elf.sections[section].data
  if (offset < 2 || offset > data.length) return false
  const op = data.readUInt16BE(offset - 2)
  return [0x4eb9, 0x4ef9, 0x4eb8, 0x4ef8, 0x4eba, 0x4efa].includes(op) || (op & 0xf000) === 0x6000 && [0, 0xff].includes(op & 0xff)
}

function assemblyRoutines(elves) {
  const routines = new Map(), names = definitions(elves)
  for (const o of elves.filter(o => !o.c)) {
    const starts = new Map(), add = (section, at, name, title) => {
      if (!routines.has(title)) routines.set(title, { name, calls: new Set() })
      if (!starts.has(section)) starts.set(section, [])
      starts.get(section).push({ at, title })
    }
    for (const s of o.elf.symbols) if (startsRoutine(o, s)) add(s.section, s.value, s.name, o.source + ':' + s.name)
    for (const section of o.elf.sections)
      if (section.size && code(o, section.index) && !starts.get(section.index)?.some(r => r.at === 0)) add(section.index, 0, section.name + '+0', o.source + ':' + section.name + '+0')
    for (const list of starts.values()) list.sort((a, b) => a.at - b.at)
    // the routine that starts nearest before an address (a binary search: a source may hold thousands)
    const holder = (section, at) => {
      const list = starts.get(section) ?? []
      let lo = 0, hi = list.length
      while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid].at <= at) lo = mid + 1; else hi = mid }
      return list[lo - 1]?.title
    }
    for (const { section, offset, symbol, addend } of o.elf.relocs) {
      const from = holder(section, offset)
      if (!from) continue
      let to
      if (!symbol.section) {
        if (!symbol.name) continue
        to = resolveGlobal(elves, symbol.name)?.title
        // a name the module defines but not as a function is data; one it does not define is the base's, listed
        // as not counted when it is called (not when it is data or an address taken)
        if (!to && !names.has(symbol.name) && inCall(o, section, offset)) to = symbol.name
      }
      else if (startsRoutine(o, symbol) && byName(symbol)) to = resolveGlobal(elves, symbol.name).title
      else if (code(o, symbol.section)) to = holder(symbol.section, (symbol.type === STT_SECTION ? 0 : symbol.value) + addend)
      if (to && to !== from) routines.get(from).calls.add(to)
    }
    for (const list of starts.values()) {
      const ring = [...new Set(list.map(r => r.title))]
      if (ring.length > 1) ring.forEach((title, i) => { const r = routines.get(title); r.calls.add(ring[(i + 1) % ring.length]); r.joined = true })
    }
  }
  for (const r of routines.values()) r.calls = [...r.calls]
  return routines
}

// The function a record's field points at: the relocation at that field, to a function symbol, to its section plus
// the function's offset, or to a name another object defines.
function fieldFunction(elves, o, at) {
  const reloc = o.elf.relocs.find(r => r.section === at.section && r.offset === at.offset)
  if (!reloc) return null
  const { symbol } = reloc
  if (symbol.type === STT_SECTION) {
    const fn = o.elf.symbols.find(s => (o.c ? s.type === STT_FUNC : startsRoutine(o, s)) && s.section === symbol.section && s.value === reloc.addend)
    if (!fn) throw new Error('a record field points into ' + o.source + ' but at no function')
    return resolveFunction(elves, fn.name, byName(fn) ? null : o.source)
  }
  if (symbol.section !== 0 && !byName(symbol)) return resolveFunction(elves, symbol.name, o.source)
  return resolveFunction(elves, symbol.name, null)
}

// objects: [{ source (as given to the compiler), object, callgraph, c }]: every object of the module, C or assembly.
const readObjects = objects => objects.map(o => ({ ...o, elf: readElemodElf(readFileSync(o.object)) }))

export function audioEntries(config, offsets, build, objects, elves = readObjects(objects)) {
  const entries = []
  for (const sub of build.subscribe) if (config.events.includes(sub.event)) entries.push({ what: sub.event + ' ' + sub.fn, ...resolveFunction(elves, sub.fn, null) })
  for (const entry of build.contribute) {
    const table = config.tables[entry.to]
    if (!table) continue
    for (const [, , to, addend] of entry.relocs) {
      const [kind, name] = [to.slice(0, 4), to.slice(4)]
      const records = elves.flatMap(o => {
        if (kind === 'sym:') return o.elf.symbols.filter(s => s.name === name && s.section !== 0 && s.type !== STT_SECTION && s.type !== STT_FUNC).map(s => ({ o, section: s.section, base: s.value }))
        if (kind === 'sec:') return o.elf.sections.filter(sec => sec.name === name).map(sec => ({ o, section: sec.index, base: 0 }))
        return []
      })
      if (!records.length) throw new Error('the record ' + to + ' contributed to ' + entry.to + ' is not in the module\'s objects')
      for (const { o, section, base } of records)
        for (const field of table.fields) {
          const fn = fieldFunction(elves, o, { section, offset: base + (addend ?? 0) + offsets[entry.to][field] })
          if (fn) entries.push({ what: entry.to + ' ' + name + (addend ? '+' + addend : '') + '.' + field, ...fn })
        }
    }
  }
  return entries
}

export function checkAudioStack({ config, offsets, build, objects, label }) {
  const elves = readObjects(objects)
  const graph = { nodes: new Map(), edges: new Map(), aliases: linkerAliases(elves), assembly: assemblyRoutines(elves) }
  for (const o of objects.filter(o => o.c)) {
    if (!existsSync(o.callgraph)) throw new Error(label + ': the compiler wrote no call graph for ' + o.source)
    parseCallgraph(readFileSync(o.callgraph, 'utf8'), graph)
  }
  const results = []
  for (const entry of audioEntries(config, offsets, build, objects, elves)) {
    if (!entry.external && !entry.assembly && graph.nodes.get(entry.title)?.bytes == null)
      throw new Error(label + ': ' + entry.what + ' is in C but its frame is not in the call graph (' + entry.title + ')')
    const r = deepest(graph, entry.title)
    results.push({ ...entry, ...r })
    if (r.bytes > config.limit) throw new Error(label + ': ' + entry.what + ' runs in the audio interrupt and needs ' + r.bytes + ' B of stack (' + r.chain.join(' -> ') + '), over the ' + config.limit + ' B this machine allows (' + config.path.replace(/^.*\/sdk\//, 'sdk/') + '). The interrupt runs on the stack of whichever task it arrived in: put buffers and large locals in static memory.' + (r.joined ? ' The routines of one assembly section are charged together, as each may reach the others: an audio entry in a section of its own is charged alone.' : ''))
  }
  return results
}
