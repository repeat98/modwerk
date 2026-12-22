// SPDX-License-Identifier: GPL-3.0-or-later
// The committed files that hold one row per module (the catalogue pin, the generated documents, the package and recipe
// files), cut into the bytes each module owns and the bytes nobody owns (the header).
//
//   aggregate(path)                 -> the listed aggregate at that path, or null
//   aggregate(path).split(text)     -> { header, rows }: header is the file's own bytes with a slot where a row stood,
//                                      rows maps an owner (a module id) to its row texts in file order
//   assemble(header, rows)          -> the file again, byte for byte
//   aggregate(path).rowDiff(a, b)   -> { owners } when only module rows differ, { all: reason } for anything else
//   aggregate(path).withoutStamps(t) -> the text with its stamp values masked (module-build.json), for comparing versions
//
// Two uses. The changed set (scripts/changed-modules.mjs) asks rowDiff whether a release touched its own rows only, so
// its check can stay with the modules it changed. And the split shows how far each file is from per-module records:
// aggregate-rows.test.mjs rebuilds five real releases' files from the header before the release and the rows after it.
// What stands in the way of real per-module records is the header and the fields listed under `shared`, which depend on
// more than one module and are the lines two releases conflict on.
//
// A file is listed only when the test reproduces it. An unlisted file, a header that differs, a key this table does not
// know, a row without an owner or rows in a new order all answer "all": the caller then judges the whole library.

const ID = /^[a-z0-9][a-z0-9-]*$/
const space = (text, at) => { while (at < text.length && ' \t\r\n'.includes(text[at])) at++; return at }

function stringEnd(text, at) {
  if (text[at] !== '"') throw new Error('expected a string at offset ' + at)
  for (let i = at + 1; i < text.length; i++) {
    if (text[i] === '\\') i++
    else if (text[i] === '"') return i + 1
  }
  throw new Error('unterminated string at offset ' + at)
}
/** The offset just past the JSON value that starts at `at`. */
function valueEnd(text, at) {
  const first = text[at]
  if (first === '"') return stringEnd(text, at)
  if (first === '{' || first === '[') {
    let depth = 0
    for (let i = at; i < text.length; i++) {
      const char = text[i]
      if (char === '"') i = stringEnd(text, i) - 1
      else if (char === '{' || char === '[') depth++
      else if (char === '}' || char === ']') { if (--depth === 0) return i + 1 }
    }
    throw new Error('unterminated value at offset ' + at)
  }
  let i = at
  while (i < text.length && !',}] \t\r\n'.includes(text[i])) i++
  if (i === at) throw new Error('expected a value at offset ' + at)
  return i
}
/** The members of the object at `at`: { key, start (of the key), valueStart, end (of the value) }. */
function members(text, at) {
  if (text[at] !== '{') throw new Error('expected an object at offset ' + at)
  const list = []
  let i = space(text, at + 1)
  if (text[i] === '}') return list
  for (;;) {
    const start = i, keyEnd = stringEnd(text, i), colon = space(text, keyEnd)
    if (text[colon] !== ':') throw new Error('expected a colon at offset ' + colon)
    const valueStart = space(text, colon + 1), end = valueEnd(text, valueStart)
    list.push({ key: JSON.parse(text.slice(start, keyEnd)), start, valueStart, end })
    i = space(text, end)
    if (text[i] === '}') return list
    if (text[i] !== ',') throw new Error('expected a comma at offset ' + i)
    i = space(text, i + 1)
  }
}
/** The elements of the array at `at`: { start, valueStart, end }. */
function elements(text, at) {
  if (text[at] !== '[') throw new Error('expected an array at offset ' + at)
  const list = []
  let i = space(text, at + 1)
  if (text[i] === ']') return list
  for (;;) {
    const end = valueEnd(text, i)
    list.push({ key: null, start: i, valueStart: i, end })
    i = space(text, end)
    if (text[i] === ']') return list
    if (text[i] !== ',') throw new Error('expected a comma at offset ' + i)
    i = space(text, i + 1)
  }
}

const byId = row => row.id
const byKey = (_, key) => key
const OCTATRACK = [
  { path: 'sdk/catalog.json', keys: ['schemaVersion', 'sourceRevision', 'modules'], sections: [{ key: 'modules', owner: byId }], shared: [] },
  { path: 'src/catalog/module-documents.json', keys: ['schemaVersion', 'revision', 'modules'], sections: [{ key: 'modules', owner: byId }], shared: [] },
  { path: 'sdk/machines/octatrack/frame-costs.json', keys: ['about', 'stock', 'earlier', 'costs'], sections: [{ key: 'costs', owner: byKey }], shared: [] },
  { path: 'sdk/machines/octatrack/module-adapters/standalone-recipes.json', keys: ['schema', 'ports'], sections: [{ key: 'ports', owner: byKey }],
    // Each port pins the hash of every file its image was built from, the package files of all modules among them.
    shared: [{ row: /^sources\.src\/engine\/assets\/[a-z-]+\.json$/, why: 'the hash of a file that holds every module\'s package' }] },
  { path: 'src/engine/assets/descriptor-recipes.json', keys: ['schema', 'revision', 'buildTag', 'sourceSha256', 'cloneBase', 'cloneStride', 'descriptorBytes', 'cloneZeroSha256', 'safeCeiling', 'recipes'],
    sections: [{ key: 'recipes', owner: byId }], shared: [] },
  { path: 'src/engine/assets/menu-recipes.json', keys: ['schema', 'revision', 'sourceSha256', 'license', 'recipes', 'repitchPatches', 'wideGuard', 'proofs'],
    // A proof row covers the set of modules placed together (and one covers none): header, so a change to it is "all".
    sections: [{ key: 'recipes', owner: byId }], shared: [{ header: /^proofs$/, why: 'placement proofs, each for a set of modules' }] },
  { path: 'src/engine/assets/dsp-packages.json', keys: ['schema', 'revision', 'license', 'packages'], sections: [{ key: 'packages', owner: byId }], shared: [] },
  { path: 'src/engine/assets/octatrack-module-packages.json', keys: ['packages', 'usbAudio'], sections: [{ key: 'packages', owner: byId }], shared: [] },
  { path: 'src/engine/assets/requested-packages.json', keys: ['schema', 'revision', 'objects', 'groups', 'composition', 'analog', 'bootstrap'],
    sections: [{ key: 'objects', owner: row => row.moduleId }, { key: 'groups', owner: row => row.moduleId }], shared: [] },
  // The build stamp: which commit and source tree the package files were built from, and each file's size and hash. Every
  // release rewrites those lines, and the stamp check (scripts/stamp-module-build.mjs, module-source.test.mjs) binds them to
  // the files, which are in the diff themselves when they changed. Its moduleVersions rows are module rows.
  { path: 'src/engine/assets/module-build.json', keys: ['schemaVersion', 'kind', 'sourceCommit', 'nativeRevision', 'sourceTreeSha256', 'compilerSha256', 'moduleVersions', 'files', 'approval', 'qualification'],
    sections: [{ key: 'moduleVersions', owner: byKey }], stamp: ['sourceCommit', 'sourceTreeSha256', 'files.*'],
    shared: [{ header: /^(?:sourceCommit|sourceTreeSha256|files\.[a-z-]+\.json)$/, why: 'one stamp for the whole build' }] },
].map(entry => ({ machine: 'octatrack', stamp: [], ...entry }))

function cut(entry, text) {
  const at = space(text, 0), top = members(text, at)
  if (space(text, valueEnd(text, at)) !== text.length) throw new Error('text after the document')
  const keys = top.map(member => member.key)
  // A key this table does not know may hold rows nobody declared. A header key that is absent (an older version of the file)
  // is no such risk: the two versions' headers then differ, which rowDiff answers with "all".
  const unknown = keys.find(key => !entry.keys.includes(key))
  const missing = [...entry.sections.map(section => section.key), ...entry.stamp.map(name => name.split('.')[0])].find(key => !keys.includes(key))
  if (unknown !== undefined) throw new Error('unknown key ' + JSON.stringify(unknown))
  if (missing !== undefined) throw new Error('missing key ' + JSON.stringify(missing))
  if (new Set(keys).size !== keys.length) throw new Error('a key appears twice')
  const member = key => top.find(item => item.key === key)
  const container = key => { const item = member(key); return text[item.valueStart] === '[' ? elements(text, item.valueStart) : members(text, item.valueStart) }
  const rows = [], separators = []
  for (const section of entry.sections) {
    const items = container(section.key)
    let separator = null
    items.forEach((item, index) => {
      const owner = section.owner(JSON.parse(text.slice(item.valueStart, item.end)), item.key)
      if (typeof owner !== 'string' || !ID.test(owner)) throw new Error(section.key + ' row ' + (item.key ?? index) + ' names no module')
      if (index) {
        const between = text.slice(items[index - 1].end, item.start)
        if (separator !== null && between !== separator) throw new Error(section.key + ' rows are not separated the same way throughout')
        separator = between
      }
      rows.push({ section: section.key, owner, start: item.start, end: item.end, first: index === 0 })
    })
    separators.push(separator)
  }
  // Stamp values: tolerated differences, never rows.
  const stamps = []
  for (const name of entry.stamp) {
    const [key, each] = name.split('.')
    if (each === '*') for (const item of container(key)) stamps.push({ start: item.valueStart, end: item.end })
    else stamps.push({ start: member(key).valueStart, end: member(key).end })
  }
  rows.sort((a, b) => a.start - b.start)
  return { rows, separators, stamps }
}

function split(entry, text) {
  const { rows } = cut(entry, text)
  const header = [], owned = new Map()
  let at = 0
  for (const row of rows) {
    header.push(text.slice(at, row.start), { owner: row.owner })
    if (!owned.has(row.owner)) owned.set(row.owner, [])
    owned.get(row.owner).push(text.slice(row.start, row.end))
    at = row.end
  }
  header.push(text.slice(at))
  return { header, rows: owned }
}

/** The file again: the header's own bytes, and at each slot the owner's next row. */
export function assemble(header, rows) {
  const next = new Map()
  let text = ''
  for (const part of header) {
    if (typeof part === 'string') { text += part; continue }
    const list = rows.get(part.owner), index = next.get(part.owner) ?? 0
    if (!list || index >= list.length) throw new Error('no row left for ' + part.owner)
    text += list[index]
    next.set(part.owner, index + 1)
  }
  for (const [owner, list] of rows) if ((next.get(owner) ?? 0) !== list.length) throw new Error('a row of ' + owner + ' has no place in the header')
  return text
}

/** The bytes outside every row and stamp value, with rows taken out together with the separator before them: equal for two
 * versions of a file exactly when nothing but rows and stamp values differs. */
function skeleton(text, { rows, stamps }) {
  const spans = [...rows.map(row => ({ start: row.start, end: row.end, row })), ...stamps].sort((a, b) => a.start - b.start)
  let out = '', at = 0
  for (const span of spans) {
    // A row after the first leaves with the separator before it, so the number of rows does not show.
    const from = span.row && !span.row.first ? at : span.start
    if (from > at) out += text.slice(at, from)
    out += span.row ? (span.row.first ? '\u0001' : '') : '\u0002'
    at = span.end
  }
  return out + text.slice(at)
}

function rowDiff(entry, baseText, headText) {
  if (typeof baseText !== 'string' || typeof headText !== 'string') return { all: 'the file was added or removed' }
  let base, head
  try { base = cut(entry, baseText); head = cut(entry, headText) } catch (error) { return { all: error.message } }
  if (skeleton(baseText, base) !== skeleton(headText, head)) return { all: 'the header changed' }
  // The separator is header bytes that no row owns. A list of one row has none to compare with, so a separator the head
  // brings to such a list is "all" too.
  if (head.separators.some((separator, index) => separator !== null && separator !== base.separators[index])) return { all: 'the separator between rows changed, or a list of one row grew' }
  const texts = (text, cutting) => {
    const map = new Map()
    for (const row of cutting.rows) { const key = row.section + '\u0000' + row.owner; if (!map.has(key)) map.set(key, { row, texts: [] }); map.get(key).texts.push(text.slice(row.start, row.end)) }
    return map
  }
  const before = texts(baseText, base), after = texts(headText, head)
  const changed = new Set()
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(key), b = after.get(key)
    if (!a || !b || a.texts.length !== b.texts.length || a.texts.some((text, index) => text !== b.texts[index])) changed.add(key)
  }
  // The rows that did not change must stand in the same order: a reordered file is not a module's own change.
  const order = cutting => cutting.rows.map(row => row.section + '\u0000' + row.owner).filter(key => !changed.has(key)).join('\u0001')
  if (order(base) !== order(head)) return { all: 'rows changed order' }
  return { owners: [...new Set([...changed].map(key => (before.get(key) ?? after.get(key)).row.owner))].sort() }
}

/** The text with each stamp value replaced by one mark: two versions of a stamped file compare byte for byte with it. */
function withoutStamps(entry, text) {
  let out = '', at = 0
  for (const span of cut(entry, text).stamps.sort((a, b) => a.start - b.start)) { out += text.slice(at, span.start) + '\u0002'; at = span.end }
  return out + text.slice(at)
}

/** The JSON paths at which two versions of one row differ, for naming the fields that depend on more than one module. */
export function fieldDiff(before, after, prefix = '') {
  if (JSON.stringify(before) === JSON.stringify(after)) return []
  const object = value => value && typeof value === 'object' && !Array.isArray(value)
  if (!object(before) || !object(after)) return [prefix]
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(key => fieldDiff(before[key], after[key], prefix ? prefix + '.' + key : key))
}

const listed = new Map(OCTATRACK.map(entry => [entry.path, Object.freeze({
  path: entry.path, machine: entry.machine, stamp: entry.stamp, shared: entry.shared,
  split: text => split(entry, text),
  rowDiff: (baseText, headText) => rowDiff(entry, baseText, headText),
  withoutStamps: text => withoutStamps(entry, text),
})]))

/** The paths of the listed aggregates. */
export const AGGREGATES = [...listed.keys()]
/** The listed aggregate at this path, or null: an unlisted file is never split, so a change to it means the whole library. */
export const aggregate = path => listed.get(path) ?? null
