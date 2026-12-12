// SPDX-License-Identifier: GPL-3.0-or-later
// Which modules a change changed, for the gates that may judge those alone (scripts/check-policy.json, "scope").
//
//   node scripts/changed-modules.mjs --base <commit> [--head <commit>] [--json]
//   changedModules({ root, base, head }) -> { all, reason, modules: [{ machine, id, folder, draft }], inert, behind }
//
// It always computes; the caller applies the policy. `all` is the answer unless every changed path is proven to be one of:
//
//   1. a file inside one module or draft folder that holds a manifest at the head (the folders come from the machine registry);
//   2. a file a module owns by its name: its build approval, its import record or imported package, its USB package or
//      Zoom effect file, its sleeve, its release notes;
//   3. a listed aggregate (scripts/aggregate-rows.mjs) in which only module rows differ: their owners join the set;
//   4. a path for which the planner would not run the module gates at all (scripts/pr-check-plan.mjs).
//
// Anything else means the whole library: a path nobody listed, a name that resolves to no module, a changed header, a
// removed manifest or folder, a symbolic link, a deleted file outside 1 and 2, no base, every path for which the planner
// plans every check, and every file the gates import that the planner misses (GATE_INPUTS in scripts/checks.mjs). So a new
// kind of input costs time until someone lists it; it never shrinks what is judged.
// When `all` is true, `modules` holds what was recognised so far and is not the set to judge. `inert` lists the paths rule 4
// accepted (scripts/test-selection.mjs reads them); a result that compared nothing has none.
import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { aggregate } from './aggregate-rows.mjs'
import { touchesBaseSize } from './base-size.mjs'
import { classifyChanges } from './change-scope.mjs'
import { GATE_INPUTS } from './checks.mjs'
import { diffEntries } from './diff-entries.mjs'
import { planPrChecks } from './pr-check-plan.mjs'
import { count } from './work-units.mjs'

const ID = /^[a-z0-9][a-z0-9-]*$/
const OCTATRACK = 'octatrack', OCTATRACK_MANIFEST = 'octamod.module.json', MODWERK_MANIFEST = 'modwerk.module.json'
// The Octatrack's module folder until 12 November 2026; import records made before then still name it.
const FORMER_OCTATRACK_FOLDER = 'sdk/octabam/modules'

/** The machines that take modules: { id, platform, folder ('sdk/<name>/modules'), manifest }, from the generated registry of the checkout. */
export function moduleMachines(root) {
  const profiles = JSON.parse(readFileSync(resolve(root, 'src/devices/machines.generated.json'), 'utf8'))
  return profiles.filter(profile => /^sdk\/[a-z0-9-]+\/modules$/.test(profile.sdk?.modules ?? ''))
    .map(profile => ({ id: profile.id, platform: profile.sdk.platform, folder: profile.sdk.modules, manifest: profile.sdk.platform === 'octabam' ? OCTATRACK_MANIFEST : MODWERK_MANIFEST }))
}

/** Whether the planner would run the module gates for a change to this path alone. A path it would not is inert here. */
export function reachesGates(path) {
  let flags
  // classifyChanges reads the manifests and catalogues it is handed; those paths are never inert.
  try { flags = classifyChanges([{ path, before: '', after: '', regular: true }]) } catch { return true }
  return planPrChecks({ files: [path], ...flags, base: touchesBaseSize(path) }).metadata !== false
}
const plansEverything = path => planPrChecks({ files: [path] }).full

/** Git objects and working files, asked for in rounds: one `git cat-file` answers every question of a round. */
function reader(root, git) {
  const known = new Map()
  let asked = new Set()
  const key = (kind, rev, path) => kind + '\0' + (rev ?? '') + '\0' + path
  const work = (kind, path) => {
    try {
      if (kind === 'exists') { statSync(resolve(root, path)); return true }
      return lstatSync(resolve(root, path)).isFile() ? readFileSync(resolve(root, path), 'utf8') : null
    } catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return kind === 'exists' ? false : null; throw error }
  }
  const ask = (kind, rev, path) => {
    if (rev === null) return work(kind, path)
    const name = key(kind, rev, path)
    if (known.has(name)) return known.get(name)
    asked.add(name)
    return kind === 'exists' ? false : null
  }
  /** Answers what the last round asked; false when it asked nothing new. */
  function settle() {
    if (!asked.size) return false
    const names = [...asked]
    asked = new Set()
    const specs = names.map(name => { const [, rev, path] = name.split('\0'); return rev + ':' + path })
    if (specs.some(spec => /[\n\r]/.test(spec))) throw new Error('A changed path holds a line break')
    const exists = names.map((name, index) => [name, specs[index]]).filter(([name]) => name.startsWith('exists\0'))
    if (exists.length) {
      const lines = git(['cat-file', '--batch-check'], exists.map(([, spec]) => spec).join('\n') + '\n').toString('utf8').split('\n')
      exists.forEach(([name], index) => known.set(name, !/ missing$/.test(lines[index])))
    }
    const texts = names.map((name, index) => [name, specs[index]]).filter(([name]) => name.startsWith('text\0'))
    if (texts.length) {
      const out = git(['cat-file', '--batch'], texts.map(([, spec]) => spec).join('\n') + '\n')
      let at = 0
      for (const [name] of texts) {
        const end = out.indexOf(10, at), header = out.subarray(at, end).toString('utf8')
        at = end + 1
        if (/ missing$/.test(header)) { known.set(name, null); continue }
        const [, type, size] = header.split(' ')
        known.set(name, type === 'blob' ? out.subarray(at, at + Number(size)).toString('utf8') : null)
        at += Number(size) + 1
      }
    }
    return true
  }
  return { ask, settle }
}

function judge({ root, entries, base, head, machines, ask }) {
  const octatrack = machines.find(machine => machine.id === OCTATRACK) ?? null
  const byFolder = new Map(machines.map(machine => [machine.folder, machine]))
  const modules = new Map(), problems = [], inert = []
  const all = (path, why) => { problems.push(path + ': ' + why) }
  const manifestAt = (rev, folder, names) => names.some(name => ask('exists', rev, folder + '/' + name))
  /** The module a folder holds, when it has a manifest at the head or had one at the base. */
  const known = (folder, names) => manifestAt(head, folder, names) || manifestAt(base, folder, names)
  const listed = (machine, id) => ID.test(id) && known(machine.folder + '/' + id, [machine.manifest]) ? { machine: machine.id, id, folder: machine.folder + '/' + id, draft: false } : null
  const drafted = id => {
    const folder = 'sdk/drafts/' + id
    if (!ID.test(id) || !known(folder, [OCTATRACK_MANIFEST, MODWERK_MANIFEST])) return null
    return { machine: draftMachine(folder), id, folder, draft: true }
  }
  // A draft names its machine in its manifest; an Octatrack draft is one by its manifest's name.
  const draftMachine = folder => {
    for (const rev of [head, base]) {
      if (ask('exists', rev, folder + '/' + OCTATRACK_MANIFEST)) return octatrack?.id ?? OCTATRACK
      const text = ask('text', rev, folder + '/' + MODWERK_MANIFEST)
      if (text !== null) { try { const machine = JSON.parse(text).machine; return typeof machine === 'string' ? machine : null } catch { return null } }
    }
    return null
  }
  const everywhere = id => [...machines.map(machine => listed(machine, id)), drafted(id)].filter(Boolean)
  /** `<id>` on the Octatrack or `<machine>-<id>`: every reading that names a module counts. */
  const named = name => [octatrack && listed(octatrack, name), ...machines.filter(machine => name.startsWith(machine.id + '-')).map(machine => listed(machine, name.slice(machine.id.length + 1)))].filter(Boolean)
  const mark = (path, found, what) => {
    if (!found.length) return all(path, what + ' names no module folder')
    for (const module of found) modules.set(module.folder, module)
  }
  /** The modules an import record names in its module, modules and root fields; null when it names none or one that is no module. */
  const recordOwners = text => {
    let record
    try { record = JSON.parse(text) } catch { return null }
    if (!record || typeof record !== 'object') return null
    const names = [], owners = []
    if (typeof record.module === 'string') names.push(record.module)
    else if (record.module !== undefined) return null
    if (Array.isArray(record.modules)) for (const item of record.modules) {
      const name = typeof item === 'string' ? item : item && typeof item === 'object' ? item.module : null
      if (typeof name !== 'string') return null
      names.push(name)
    } else if (record.modules !== undefined) return null
    for (const name of names) {
      const slash = name.indexOf('/'), machine = slash < 0 ? null : machines.find(item => item.id === name.slice(0, slash))
      const found = slash < 0 ? everywhere(name) : machine ? [listed(machine, name.slice(slash + 1))].filter(Boolean) : []
      if (!found.length) return null
      owners.push(...found)
    }
    if (typeof record.root === 'string') {
      const at = /^(sdk\/[a-z0-9-]+\/modules|sdk\/drafts)\/([^/]+)\/?$/.exec(record.root)
      const machine = at && (byFolder.get(at[1]) ?? (at[1] === FORMER_OCTATRACK_FOLDER ? octatrack : null))
      const found = !at ? null : at[1] === 'sdk/drafts' ? drafted(at[2]) : machine ? listed(machine, at[2]) : null
      if (!found) return null
      owners.push(found)
    } else if (record.root !== undefined) return null
    return owners.length ? owners : null
  }

  for (const entry of entries) {
    const { path, status } = entry
    if (!'AMD'.includes(status)) { all(path, 'an unmerged path or a change of file type'); continue }
    if ([entry.oldMode, entry.newMode].some(mode => mode === '120000' || mode === '160000')) { all(path, 'a symbolic link or a submodule'); continue }
    if (head === null && status !== 'D') {
      let regular = false
      try { regular = lstatSync(resolve(root, path)).isFile() } catch { /* gone since the diff: not a regular file */ }
      if (!regular) { all(path, 'not a regular file'); continue }
    }
    if (plansEverything(path)) { all(path, 'the planner runs every check for this path'); continue }
    // The planner misses these (rule 4 would call them inert), yet every module's verdict reads them.
    if (GATE_INPUTS.includes(path)) { all(path, 'the module gates import this file'); continue }
    const removed = status === 'D'
    let match

    // 1. Inside a module or draft folder.
    if ((match = /^(sdk\/[a-z0-9-]+\/modules)\/(?:(_submissions)\/)?([^/]+)\/(.+)$/.exec(path)) && byFolder.has(match[1]) && (match[2] || !match[3].startsWith('_'))
      || (match = /^(sdk\/drafts)\/()([^/]+)\/(.+)$/.exec(path))) {
      const machine = byFolder.get(match[1]) ?? null, draft = !machine || !!match[2], id = match[3], rest = match[4]
      const folder = match[1] + '/' + (match[2] ? match[2] + '/' : '') + id
      const manifests = machine ? [machine.manifest] : [OCTATRACK_MANIFEST, MODWERK_MANIFEST]
      if (!ID.test(id)) { all(path, 'not a module folder name'); continue }
      if (!manifestAt(head, folder, manifests)) { all(path, manifestAt(base, folder, manifests) ? 'the module folder or its manifest was removed' : 'the folder holds no module manifest'); continue }
      if (removed && manifests.includes(rest)) { all(path, 'a manifest was removed'); continue }
      modules.set(folder, { machine: machine ? machine.id : draftMachine(folder), id, folder, draft })
      continue
    }
    // 2. Owned by a module through its name.
    if ((match = /^sdk\/approvals\/([^/]+)-build-approval\.json$/.exec(path))) {
      mark(path, [octatrack && listed(octatrack, match[1]), drafted(match[1])].filter(Boolean), 'the approval')
      continue
    }
    if (/^sdk\/imports\/[^/]+\.json$/.test(path)) {
      const records = [ask('text', base, path), removed ? null : ask('text', head, path)].filter(text => text !== null)
      const owners = records.map(recordOwners)
      if (!records.length || owners.includes(null)) all(path, 'the import record names no module (module, modules or root), or one that has no folder')
      else for (const module of owners.flat()) modules.set(module.folder, module)
      continue
    }
    if ((match = /^sdk\/imports\/packages\/([^/]+)\/.+$/.exec(path))) { mark(path, everywhere(match[1]), 'the package folder'); continue }
    if ((match = /^public\/octatrack-modules\/([^/]+)\/.+$/.exec(path))) { mark(path, [octatrack && listed(octatrack, match[1])].filter(Boolean), 'the package folder'); continue }
    if ((match = /^public\/zoom-effects\/([^/]+)\/.+$/.exec(path))) {
      mark(path, machines.filter(machine => machine.platform === 'zdl').map(machine => listed(machine, match[1])).filter(Boolean), 'the effect folder')
      continue
    }
    if ((match = /^public\/module-sleeves\/([^/]+)\.svg$/.exec(path)) || (match = /^src\/community\/module-changelogs\/([^/]+)\.json$/.exec(path))) {
      mark(path, named(match[1]), 'the file name')
      continue
    }
    // Every other deleted file plans every check (scripts/change-scope.mjs: nothing can find all readers of a file that is gone).
    if (removed) { all(path, 'a deleted file that no module owns'); continue }
    // 3. A listed aggregate in which only module rows differ.
    const rows = aggregate(path)
    if (rows) {
      const difference = rows.rowDiff(ask('text', base, path), ask('text', head, path))
      if (difference.all) { all(path, difference.all); continue }
      const machine = machines.find(item => item.id === rows.machine)
      for (const owner of difference.owners) mark(path, [machine && listed(machine, owner), drafted(owner)].filter(Boolean), 'the row of ' + owner)
      continue
    }
    // 4. Nothing the module gates run for.
    if (!reachesGates(path)) { inert.push(path); continue }
    all(path, 'no module owns this path and no listed aggregate holds it')
  }
  return { modules: [...modules.values()].sort((a, b) => a.folder < b.folder ? -1 : a.folder > b.folder ? 1 : 0), problems, inert }
}

export function changedModules({ root = fileURLToPath(new URL('..', import.meta.url)), base = null, head = null, warn = console.warn } = {}) {
  if (!base) return { all: true, reason: 'no base to compare with', modules: [], behind: null }
  const difference = diffEntries({ root, base, head, warn })
  if (!difference.entries.length) return { all: true, reason: 'no changed files: the planner runs every check', modules: [], behind: difference.behind }
  const machines = moduleMachines(root)
  const git = (args, input) => { count('gitSpawns'); return execFileSync('git', args, { cwd: root, input, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 }) }
  const { ask, settle } = reader(root, git)
  let result
  // Each round may ask for objects the last one's answers led to (a folder, then its manifest): a handful of rounds at most.
  for (let round = 0; ; round++) {
    result = judge({ root, entries: difference.entries, base: difference.commit, head: difference.head, machines, ask })
    if (!settle()) break
    if (round > 8) throw new Error('The changed set did not settle')
  }
  const { modules, problems, inert } = result
  const reason = problems.length ? problems[0] + (problems.length > 1 ? ' (and ' + (problems.length - 1) + ' more)' : '') : null
  return { all: problems.length > 0, reason, modules, inert, behind: difference.behind }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), option = name => { const index = args.indexOf(name); return index < 0 ? null : args[index + 1] ?? null }
  if (!option('--base')) { console.error('Pass --base <commit> [--head <commit>] [--json]'); process.exit(2) }
  try {
    // Warnings go to standard error, so standard output stays one JSON document.
    const result = changedModules({ base: option('--base'), head: option('--head'), warn: message => console.error(message) })
    if (args.includes('--json')) console.log(JSON.stringify(result))
    else {
      console.log(result.all ? 'all modules: ' + result.reason : result.modules.length + ' changed module' + (result.modules.length === 1 ? '' : 's') + ':')
      for (const module of result.modules) console.log('  ' + (module.machine ?? '?') + '/' + module.id + (module.draft ? ' (draft)' : '') + '  ' + module.folder)
    }
  } catch (error) { console.error(error.message); process.exit(1) }
}
