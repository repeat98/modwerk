// Will this pull request merge without the owner's help? Run it before every push:
//
//   npm run pr:ready                        # any change: up to date, regenerated, the contract checks green, module:doctor for each
//                                           # module the branch changes (not with --draft); CI runs the long suites
//   npm run pr:ready -- --full              # also full Vitest and the SDK suite on this computer, as npm run check runs them
//   npm run pr:ready -- --commit "Message"  # check a fully staged change once, commit it, then finish the PR checks
//   npm run pr:ready -- --author <login>    # a registered author's update: also the bot's merge scope
//   npm run pr:ready -- --remote upstream   # the remote that holds Modwerk's main (default: upstream, else origin)
//   npm run pr:ready -- --base-branch base/<machine>-next   # a pull request into that branch, not main: fetched, merged and compared with it
//   npm run pr:ready -- --body FILE.md      # also the description, as CI's describe check reads it (with --draft, as a draft)
//
// It reads and writes only this checkout, plus the agent board's claims and inbox (docs/AGENT_BOARD.md): no push, no GitHub API.
// CI repeats the same checks against the PR's base, and the author-update bot runs the same scope inspection
// (scripts/author-update-git.mjs).
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { VERDICT_FILES } from './checks.mjs'
import { alternation, moduleFolders } from './machine-folders.mjs'
import { tidy } from './lane.mjs'
import { draft, markDraft } from './owed.mjs'
import { findPython, pythonRefusal } from './python.mjs'
import { changedFiles as branchFiles, descriptionProblems, instrumentFiles, readDescription } from './pr-body.mjs'
import { nodeProblem } from './require-node.mjs'

const nodeRefusal = await nodeProblem()
if (nodeRefusal) { console.error(nodeRefusal); process.exit(1) }

const GENERATORS = [['licenses:generate'], ['machines:generate'], ['modules:generate']]

// The checks that judge a module. A module pull request never edits them: a red check names the fix, and a wrong check is its own
// Fix: pull request (AGENTS.md, "Setup and checks"). A module release still carries its builder list, assets, comparisons and test lists.
const MODULE_FOLDER = new RegExp(`^sdk\\/(?:${alternation(moduleFolders())})\\/modules\\/[^/]+\\/|^sdk\\/drafts\\/[^/]+\\/`)
// Generated from VERDICT_FILES (scripts/checks.mjs, `gate`): a path there is a file, or a folder when it ends in "/".
const GATE = new RegExp('^(?:' + VERDICT_FILES.filter(item => item.gate).map(item => item.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (item.path.endsWith('/') ? '' : '$')).join('|') + ')')
/** The gate files a change edits while it also adds or changes a module; [] when it changes no module. */
export function gateEdits(files) {
  return files.some(file => MODULE_FOLDER.test(file)) ? files.filter(file => GATE.test(file)) : []
}
/** The modules a change touches, as module:doctor takes them: ['<id>'] for a module folder, ['--draft', '<id>'] for a draft.
 * The contract check never runs the doctor, and CI runs it only in the long library suite, so a stale performance stamp or
 * qualification hash passed pr:ready and failed CI (#2757, 9 December 2026). A folder `present` says is gone at the head is left
 * out: a listed draft's files move to its machine's folder, and the doctor finds no draft to check. */
export function changedModules(files, present = () => true) {
  const found = new Map()
  for (const file of files) {
    const match = MODULE_FOLDER.exec(file)
    if (!match || !present(match[0])) continue
    const draft = match[0].startsWith('sdk/drafts/'), id = match[0].split('/').at(-2)
    found.set((draft ? 'draft:' : '') + id, draft ? ['--draft', id] : [id])
  }
  return [...found.values()]
}

// The base: its hooks and tables, the shared services and adapter code, its loader and the committed base image. Base changes go directly onto the
// machine’s cumulative owner-reviewed draft, merged before a module uses it (docs/module-guides/README.md#propose-a-hook). The per-module recipe
// files beside the adapters (*.json, *.py) are a module's own and stay in its pull request.
const BASE = /^(?:sdk\/machines\/[^/]+\/(?:events\.json$|site-events\.json$|dsp-sites\.json$|base-binding\.json$|HOOKS\.md$|include\/|elekloader\/|module-adapters\/[^/]+\.(?:c|h|cpp|s)$)|src\/engine\/assets\/[a-z0-9-]+-base(?:[.-]|$))/
// Adapter sources that one module's package builder compiles and no base build does: that module's own, as its recipe rows
// are (usb_audio_settings.c: USB Audio's settings and routing, compiled into its package by usb_audio_package.py only).
export const PACKAGE_ONLY = new Set(['sdk/machines/octatrack/module-adapters/usb_audio_settings.c'])
const isBase = file => BASE.test(file) && !PACKAGE_ONLY.has(file)
/** The base files a change edits while it also adds or changes a module; [] when it changes no module. */
export function baseEdits(files) {
  return files.some(file => MODULE_FOLDER.test(file)) ? files.filter(isBase) : []
}

// CI refuses both in contributors' module pull requests opened from this day; earlier ones and the owner's are judged in review.
export const MODULE_SCOPE_REQUIRED_FROM = '2026-11-09'
/** A machine's cumulative base branch, base/<machine>-next. */
export const BASE_NEXT = /^base\/[^/]+-next$/
/** CI's refusals for one pull request: [] for the owner's, for one opened before MODULE_SCOPE_REQUIRED_FROM, or for one in scope.
 * `promotion` marks the cumulative pull request from base/<machine>-next in the same repository into main: every base and module
 * change on that branch passed this rule in its own pull request into it, so together they are not refused for touching both. */
export function moduleScopeProblems(files, { author = null, owner = null, openedAt = null, promotion = false } = {}) {
  if (!author || author.toLowerCase() === owner?.toLowerCase() || (openedAt ?? '').slice(0, 10) < MODULE_SCOPE_REQUIRED_FROM) return []
  const problems = [], gates = gateEdits(files), base = promotion ? [] : baseEdits(files)
  if (gates.length) problems.push(gateProblem(gates))
  if (base.length) problems.push(baseProblem(base))
  return problems
}
const gateProblem = files => 'This pull request changes a module and also ' + files.join(', ') + ': a check that judges modules. A red check names the fix; never change the check to pass it. If the check itself is wrong, send the correction as its own Fix: pull request for the owner to review, and let the module wait for it.'
const baseProblem = files => 'This pull request changes a module and also the base: ' + files.join(', ') + '. Add the base commits directly to the machine’s base/<machine>-next branch and update its cumulative draft (docs/DEVELOPER_WORKFLOW.md#change-a-base). Resume the module on main once that draft has shipped.'

/** Extra reminders on release/<module> branches (catalog first releases from a fork). */
export function releaseBranchNotes(branch, changed) {
  const match = /^release\/([^/]+)$/.exec(branch ?? '')
  if (!match || !changed.some(file => MODULE_FOLDER.test(file))) return []
  const id = match[1]
  return [
    `Release branch release/${id}: run npm run module:doctor -- --draft ${id} --release and module:qualify on the shipping base (docs/ADD_A_MODULE.md). A development twin alone is not the catalog record.`,
    'Shared scripts (scripts/octatrack-qualify.py, checks, workflows) go in a separate Fix: or Workflow: PR; this branch should hold the module, catalog rows, evidence and packages only.',
  ]
}

/** When the push remote is a fork, say where the upstream PR reads its commits from. */
export function forkVisibilityNote(pushUrl) {
  if (!pushUrl || /(^|:|\/)repeat98\/modwerk(\.git)?$/i.test(pushUrl)) return null
  const short = pushUrl.replace(/^git@github.com:/, '').replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '')
  return `Push remote ${short} is your fork: repeat98/modwerk updates only when this branch is pushed there (often git remote add fork … && git push -u fork HEAD). A local commit alone does not move the open upstream PR.`
}

/** Why the checks cannot run, or null: npm run check needs Python 3.12+ (scripts/python.mjs finds one). macOS's own 3.9 crashes
 * inside scripts/module-compat.py while it loads the Octatrack manifests, and 3.10 or 3.11 inside sdk:check, which parses Octatrack
 * build tools written with 3.12's f-strings, both with no word on why. */
export function localPythonProblem() {
  const { command, tried } = findPython()
  return command ? null : pythonRefusal(tried)
}

/** The branch the pull request targets: main, or the one --base-branch names (a machine's base/<machine>-next). The fetch, the
 * merge, the checks' base and the changed files all follow it: a branch cut from base/<machine>-next and compared with main
 * took main's commits in and counted every base file of that branch as its own (#2188). */
export function targetBranch(argv) {
  const index = argv.indexOf('--base-branch')
  if (index < 0) return 'main'
  const name = argv[index + 1]
  if (!name || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(name) || name.includes('..') || name.endsWith('/') || name.endsWith('.lock')) throw new Error('--base-branch needs the branch the pull request targets, for example base/analog-rytm-mkii-next.')
  return name
}

/** Merges the target branch (main, as a rule) into a clean branch that lacks it. A conflict is aborted, leaving the branch as it was, and its files are returned. */
export function mergeMain(git, ref) {
  try {
    git('merge', '--no-edit', ref)
    return { merged: true, conflicts: [] }
  } catch {
    const conflicts = (() => { try { return git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean) } catch { return [] } })()
    try { git('merge', '--abort') } catch { /* nothing started */ }
    return { merged: false, conflicts }
  }
}

// The author scope pairs a module with its elekloader packages only where the catalog names the device <machine>-mk1
// (src/release/author-updates.ts, scripts/author-update-git.mjs): the Digitakt and the Digitone. On another elemod machine
// a release with its package is refused as a change to other modules' packages, and one without as a Digitakt/Digitone
// update that lacks them: neither says the cause. Documentation and manifest updates pass there.
const AUTHOR_PACKAGE_FOLDERS = new Set(['digitakt', 'digitone'])
const AUTHOR_PACKAGE_REFUSAL = /^(?:Other elekloader modules|The authored package must retain|A Digitakt\/Digitone runtime update)/
/** Why an author update was refused and what to do, from the scope's own error and the files the branch changes. */
export function authorRefusal(error, files = []) {
  const elemod = moduleFolders('elemod')
  const folders = [...new Set(files.map(file => /^sdk\/([a-z0-9-]+)\/modules\/[^/]+\//.exec(file)?.[1]).filter(folder => elemod.includes(folder)))]
  if (AUTHOR_PACKAGE_REFUSAL.test(error) && folders.length && !folders.some(folder => AUTHOR_PACKAGE_FOLDERS.has(folder))) return `This is not an automatic author update: the bot merges code and package releases for the Octatrack, the Digitakt and the Digitone only, and this branch changes a module's code or package under ${folders.map(folder => 'sdk/' + folder + '/modules').join(', ')}. Run npm run pr:ready without --author; a maintainer merges it.`
  return `This is not an automatic author update (${error}). Keep the PR to your own module's folder and its changelog entry, or ask the owner for a review.`
}

/** The command that reruns a check against the same base and part, skipping the steps that passed and that nothing changed
 * since reaches (scripts/check-entry.mjs, carriedSteps). */
export const rerunCommand = ({ base = null, part = null } = {}) => ['npm run check --', ...base ? ['--base', base] : [], ...part ? ['--part', part] : [], '--rerun-failed'].join(' ')

/** The verdict from what was found; every problem says what to do. `rerun` is the exact command that reruns the check pr:ready ran. */
export function readiness({ python = null, dirty = [], behind = false, remote = 'upstream', target = 'main', regenerated = [], checkPassed = true, rerun = rerunCommand({ base: remote + '/' + target }), author = null, scope = null, changed = [], guideEdits = [], gateEdits = [], baseEdits = [], instrument = [], baseDraft = instrument.some(file => BASE.test(file)), compiled = null, board = null, conflicts = [], draftOnly = false, description = null, releaseNotes = [], forkNote = null, doctorFailed = [] }) {
  const problems = [...board?.problems ?? []], notes = [...releaseNotes, forkNote, ...board?.notes ?? []].filter(Boolean)
  if (python) problems.push(python)
  // module:doctor for each module the branch changes: CI's library suite runs the same lines, after the push.
  for (const args of doctorFailed) problems.push('npm run module:doctor -- ' + args.join(' ') + ' failed: fix the lines marked ✗ above (CI fails the same lines after the push).')
  if (gateEdits.length) problems.push(gateProblem(gateEdits))
  if (baseEdits.length) problems.push(baseProblem(baseEdits))
  if (dirty.length) problems.push('Commit or discard these changes first; only commits reach the PR: ' + dirty.join(', '))
  if (behind) problems.push(conflicts.length
    ? `Merging current ${target} conflicts in ${conflicts.join(', ')}. Run git merge ${remote}/${target}, resolve them, commit, then run this again.`
    : `Your branch does not contain current ${target}. Merge it (git merge ${remote}/${target}), resolve any conflict, then run this again.`)
  if (regenerated.length) problems.push('The generated files were stale. They are regenerated now; commit them: ' + regenerated.join(', '))
  if (!checkPassed) problems.push('npm run check failed: fix every failure above; CI runs the same checks. Between fixes, ' + rerun + ' skips what already passed (do not pipe check through tail; the shell may report tail\'s exit code).')
  // --body: the description, as CI's describe check reads it (scripts/pr-body.mjs); null when no description was given.
  for (const problem of description ?? []) problems.push('Description: ' + problem)
  if (author) {
    if (scope?.error) problems.push(authorRefusal(scope.error, changed))
    else if (scope) notes.push('Automatic merge: the bot can merge this update to ' + scope.modules.join(', ') + ' once both release boxes are ticked and CI is green.')
  } else if (!baseDraft) notes.push('For a first release, ask a device reviewer or repository maintainer to review and merge once CI is green. Shared changes go to a maintainer.')
  // pr:ready has no toolchain, so it can only say which packages CI rebuilds in Docker and how to reproduce them first (DEVELOPER_WORKFLOW.md, "Compiled packages").
  if (compiled?.octatrack) notes.push('CI rebuilds the Octatrack packages (octatrack-source) and requires the committed ones to match. pr:ready cannot run that: before you push, reproduce them with bash scripts/build-modules-isolated.sh <clean checkout> <new dir> <image id> from a clean, committed tree ("Compiled packages" in docs/DEVELOPER_WORKFLOW.md).')
  if (compiled?.elemod) notes.push('CI rebuilds the Digitakt, Digitone, Rytm and Four packages (elemod-source) and requires the committed ones to match. pr:ready cannot run that: before you push, run bash scripts/build-elemod-isolated.sh and node scripts/verify-elemod-release-exports.mjs <dir> from a clean, committed tree ("Compiled packages" in docs/DEVELOPER_WORKFLOW.md).')
  // The guides are the context every later agent reads, so each PR says what they lacked or got wrong (AGENTS.md, "Fold what you learn back").
  notes.push('What did the guides lack or get wrong while you did this? ' + (guideEdits.length
    ? 'Guide edits on this branch: ' + guideEdits.join(', ') + '. Say in the PR what they fix. If a developer working now could hit it before this merges, post it on the agent board yourself: npm run board -- finding <topic> <key> "…" --pr <n>.'
    : 'No guide edit is on this branch: fix it where a reader would look (docs/, AGENTS.md, the machine guide; for a module release, a separate Docs: PR), or write "nothing" in the PR.'))
  // Ready means the checks pass, not that anything ran on a unit (#1694 went up ready to merge after only development twins had).
  if (baseDraft) notes.push('Add these base commits directly to base/<machine>-next and update its cumulative draft. Start the machine’s cumulative draft only if none is open. Record the exact build and unit results there. The owner marks it ready after extensive hardware testing (docs/DEVELOPER_WORKFLOW.md#change-a-base).')
  else if (instrument.length) notes.push('This changes what runs on an instrument (' + instrument.slice(0, 3).join(', ') + (instrument.length > 3 ? ` and ${instrument.length - 3} more` : '') +
    '): open the pull request as a draft (gh pr create --draft) and mark it ready only after the developer has tested the exact build on a unit. The description then names it on a line of its own ("Tested on a unit: base 8d1db124 (or the package\'s sha256), MKII, what ran", or "Not tested on a unit: <why>" for the owner to decide); CI refuses a ready one without it. Until then, pr:ready -- --draft and the draft\'s CI list missing qualification, captures or approval as warnings.')
  // A base draft changes what runs on an instrument, so CI's describe check wants its Edge cases table even as a draft.
  if (baseDraft) notes.push((description ? '' : 'Check the cumulative draft’s description as CI\'s describe check does, Edge cases table included: npm run pr:body -- FILE.md --draft, or here with --body FILE.md --draft. ') +
    'Watch the existing cumulative draft’s checks with gh pr checks <number> --watch. If ' + target + ' moves before the merge, run this again.')
  else {
    notes.push(description ? 'Push and open or update the PR with the description you checked.'
      : 'Push and open or update the PR using the description template. Check the description first with npm run pr:body -- FILE.md (add --draft for a draft), or here with --body FILE.md: the same rules as CI\'s describe check.')
    if (!draftOnly && !problems.length) notes.push('Once the work and testing are complete, run gh pr view <URL> --json state,headRefOid,isDraft. On the checked commit, run gh pr ready <URL> if it is a draft. Read the state again and verify isDraft is false before reporting it ready.')
    notes.push('Watch gh pr checks <URL> --watch until green. If ' + target + ' moves before the merge, run this again and push.')
  }
  return { ok: problems.length === 0, problems, notes, instrument: instrument.length > 0, baseDraft }
}

/** What an unreachable board or a signed-out developer leaves unannounced; the pull request still shows the work. */
const unclaimed = items => 'This branch adds ' + items.map(item => item.kind + ' ' + item.key).join(', ') + ', not on the board yet. Nothing waits on it; to announce '
  + (items.length > 1 ? 'them' : 'it') + ': ' + items.map(item => 'npm run board -- claim ' + item.kind + ' ' + item.key).join('; ') + '.'

/** Claim on the agent board what this branch adds (a module, a hook or table index, a migration), so others see it.
 * Only someone else's numbered slot (board.EXCLUSIVE) stops Ready; everything else, a signed-out developer and a refused
 * claim included, is a note. */
export async function boardClaims(root, base, board) {
  const needed = board.neededClaims({ root, base })
  if (!needed.length) return null
  const problems = [], notes = []
  let login, compared
  try { login = await board.whoami(); compared = await board.compareClaims(needed, login, { pullRequest: board.branchPullRequest(root) }) } catch (error) {
    if (error instanceof board.BoardUnavailable) return { problems, notes: ['Board: claims not checked. ' + error.message + ' ' + unclaimed(needed)] }
    throw error
  }
  for (const item of compared.others) if (board.EXCLUSIVE.includes(item.kind)) problems.push(`${item.kind} ${item.key} (${item.why}) is claimed by ${board.describeClaim(item.claim)} on the agent board. A number has one holder: take the next free one (docs/AGENT_BOARD.md).`)
  else notes.push(`Board: ${item.kind} ${item.key} (${item.why}) is also claimed by ${board.describeClaim(item.claim)}. Tell them what you are doing and carry on (npm run board -- ask ${item.kind} ${item.key} "…").`)
  // A claim this pull request's holder keeps for it (a maintainer finishing their PR) stays theirs: claiming it would be refused.
  const forPull = compared.mine.filter(item => item.claim.holder !== login?.toLowerCase())
  for (const item of forPull) notes.push('Board: ' + item.kind + ' ' + item.key + ' is held for this pull request by ' + board.describeClaim(item.claim) + '; left with them.')
  const open = [...compared.free, ...compared.unknown, ...compared.mine.filter(item => !forPull.includes(item))]
  if (!login && open.length) notes.push('Board: signed out (npm run board -- login). ' + unclaimed(open))
  else for (const item of open) {
    try {
      // A claim says what the work is; a note its holder wrote by hand stays, and one the server refuses never costs the claim.
      // A run you hold that covers this item is renewed whole, so claiming the part never gives up the rest of the run.
      const request = { kind: item.kind, key: item.claim?.key ?? item.key, branch: board.currentBranch(root) }, note = item.claim?.note ? '' : item.note
      const result = note ? await board.claim({ ...request, note }).catch(error => { if (error instanceof board.BoardError && error.status === 400) return board.claim(request); throw error }) : await board.claim(request)
      notes.push((result.renewed ? 'Board: renewed your claim on ' : 'Board: claimed ') + item.kind + ' ' + request.key + ' for @' + login + '.')
    } catch (error) {
      if (error instanceof board.BoardUnavailable) { notes.push('Board: could not claim ' + item.kind + ' ' + item.key + '. ' + error.message + ' ' + unclaimed([item])); continue }
      notes.push('Board: could not claim ' + item.kind + ' ' + item.key + ': ' + error.message)
    }
  }
  return { problems, notes }
}

/** Run the full check before committing, then bind its result to the tree Git actually committed. */
export function checkAndCommit(root, git, message, check) {
  const branch = git('branch', '--show-current'), parent = git('rev-parse', 'HEAD')
  if (!branch || branch === 'main') throw new Error('--commit needs a checked-out topic branch.')
  const inProgress = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer']
  if (inProgress.some(name => existsSync(resolve(root, git('rev-parse', '--git-path', name))))) {
    throw new Error('Finish the Git operation in progress before using --commit.')
  }
  const stagedTree = () => {
    const status = git('status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--ignore-submodules=none')
    if (!status || status.split('\0').filter(Boolean).some(entry => entry[1] !== ' ')) {
      throw new Error('--commit needs a fully staged change. Review git status and stage the files you intend to commit.')
    }
    return git('write-tree')
  }
  const tree = stagedTree()
  if (!check()) return false
  if (git('branch', '--show-current') !== branch || git('rev-parse', 'HEAD') !== parent || stagedTree() !== tree) {
    throw new Error('The branch, HEAD or staged files changed during the check. Review git status and run pr:ready again.')
  }
  console.log(git('commit', '-m', message))
  if (git('branch', '--show-current') !== branch || git('show', '-s', '--format=%T %P', 'HEAD') !== tree + ' ' + parent) {
    throw new Error('The resulting commit differs from the checked tree or parent. Inspect the commit and run pr:ready again.')
  }
  return true
}

// The contract run leaves ownership.test.mjs to CI. The index covers both a staged --commit and a clean branch.
// Count a rename's destination as a new path and ignore deleted files.
export async function missingCheckAreas(git, base) {
  const added = git('diff', '--cached', '--no-renames', '--diff-filter=A', '--name-only', '-z', base, '--')
  if (!added) return []
  const { areaRule } = await import('./pr-check-plan.mjs')
  return added.split('\0').filter(path => path && areaRule(path) === null)
}

async function main(argv) {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd()
  const option = name => { const index = argv.indexOf(name); return index < 0 ? null : argv[index + 1] }
  const remotes = git('remote').split('\n')
  const remote = option('--remote') ?? (remotes.includes('upstream') ? 'upstream' : 'origin')
  const target = targetBranch(argv)
  const author = option('--author')?.replace(/^@/, '') ?? null
  const commit = option('--commit')
  // --draft: the pull request stays a draft until the exact build ran on a unit, so missing release evidence warns (scripts/modules.mjs).
  if (argv.includes('--draft')) markDraft()
  if (argv.includes('--commit') && (!commit?.trim() || commit.startsWith('--'))) throw new Error('--commit needs a commit message.')
  const bodyFile = option('--body')
  if (argv.includes('--body') && (!bodyFile || bodyFile.startsWith('--'))) throw new Error('--body needs the description file (or - for stdin).')
  // Read before the long check, so a wrong path stops at once.
  const body = bodyFile ? readDescription(bodyFile) : null
  const npmCli = process.env.npm_execpath
  if (!npmCli) throw new Error('Run this through npm run pr:ready.')
  tidy() // under 30 GB free, removes the other worktrees that are clean, pushed and idle for a day
  const npm = (...args) => spawnSync(process.execPath, [npmCli, 'run', ...args], { cwd: root, stdio: 'inherit' }).status === 0
  const changedFiles = () => git('status', '--porcelain', '--untracked-files=all').split('\n').filter(Boolean).map(line => line.slice(3))

  console.log(`Fetching ${remote}/${target}`)
  // A single-branch clone may fetch the target only into FETCH_HEAD. Update the
  // tracking ref too, so the suggested `git merge <remote>/<target>` is useful.
  git('fetch', '--no-tags', remote, `refs/heads/${target}:refs/remotes/${remote}/${target}`)
  const base = git('rev-parse', 'FETCH_HEAD')
  let head = git('rev-parse', 'HEAD'), dirty = changedFiles()
  let behind = false
  try { git('merge-base', '--is-ancestor', base, head) } catch { behind = true }
  // A clean branch takes its current target (main, as a rule) here rather than stopping, and a target that moves during the run
  // needs no second run: the PR's CI checks the merge with the newest one. A conflict stays the developer's to resolve.
  let conflicts = []
  if (behind && !dirty.length) {
    const merge = mergeMain(git, `${remote}/${target}`)
    if (merge.merged) { head = git('rev-parse', 'HEAD'); behind = false; console.log(`Merged current ${remote}/${target} into this branch.`) }
    conflicts = merge.conflicts
  }
  const python = localPythonProblem(root)
  // An author's committed branch: the bot's scope reads only Git objects and takes a second or two, so a refusal stops
  // here, before the replay and the full check (--commit runs it on the new commit, below).
  let scope = null
  if (author && !commit && !behind && !dirty.length && head !== base) {
    scope = await authorScope(root, git, base, head, author)
    if (scope.error) {
      console.log('\n✗ ' + authorRefusal(scope.error, git('diff', '--name-only', base + '...' + head).split('\n').filter(Boolean)))
      console.log('Not ready yet. The full check has not run.')
      return 1
    }
  }
  // Assign before the expensive check. Ignored replay files leave the staged tree unchanged.
  const eligible = commit ? dirty.length && !git('ls-files', '--others', '--exclude-standard') && !git('diff', '--name-only') : !dirty.length && head !== base
  if (!python && !behind && eligible) {
    const missing = await missingCheckAreas(git, base)
    if (missing.length) {
      console.error('No check area covers these new paths:\n' + missing.map(path => '  ' + path).join('\n'))
      console.error('Use the naming pattern for the relevant area in scripts/pr-check-plan.mjs. See docs/CHECKS.md.')
      console.log('Not ready yet. The full check has not run.')
      return 1
    }
    const { localReplay } = await import('./agent-eval/run.mjs')
    const tree = commit ? git('write-tree') : git('rev-parse', 'HEAD^{tree}')
    if (!localReplay(tree, remote, option('--eval-agent'))) return 2
  }
  // Each step runs only when the ones before it passed, so the first problem is the one to fix.
  let regenerated = [], checkPassed = true
  // The contract part only: generators, catalogue, release notes, lint, types, the bundle and a narrow change's own tests. Full
  // Vitest and the SDK suite run in the pull request's CI, in parallel on its machines: here they took 5 to 30 minutes and
  // every session on the computer queued behind them (4 December 2026). --full runs them here too, as npm run check does.
  const full = argv.includes('--full'), part = full ? null : 'contract'
  const check = () => npm('check', '--', '--base', base, ...(part ? ['--part', part] : []))
  if (commit && !python && !behind) {
    if (!checkAndCommit(root, git, commit, check)) {
      console.error('The full check failed. Fix the failure before committing.')
      return 1
    }
    head = git('rev-parse', 'HEAD')
    dirty = changedFiles()
    // The board checks additions by commit. Run that gate on the new HEAD before the usual author and PR checks.
    checkPassed = npm('board', '--', 'check', '--base', base)
  } else if (!python && !dirty.length && !behind) {
    // A passing check proved every generated file current, so the generators run only after a failure: stale files are then
    // the first problem to fix, and the next run checks the rest. A generator that fails leaves the check's own report.
    checkPassed = check()
    if (!checkPassed) {
      for (const args of GENERATORS) if (!npm(...args)) break
      regenerated = changedFiles()
      if (regenerated.length) checkPassed = true
    }
  }
  if (author && !behind && !scope) scope = await authorScope(root, git, base, head, author)
  const changed = git('diff', '--name-only', base + '...' + head).split('\n').filter(Boolean)
  const guideEdits = changed.filter(file => /^(?:AGENTS\.md|sdk\/AGENTS\.md|docs\/|sdk\/machines\/[^/]+\/README\.md$)/.test(file))
  let compiled = null
  if (!dirty.length && !behind) {
    const { readChangeScope } = await import('./change-scope.mjs')
    const changes = readChangeScope({ root, base, head })
    compiled = { octatrack: changes.modules, elemod: changes.elemod }
  }
  // The agent board: claim what the branch adds, and say what waits in the developer's board inbox.
  const boardModule = !dirty.length && !behind ? await import('./agent-board.mjs') : null
  const claimed = boardModule && await boardClaims(root, base, boardModule), waiting = boardModule ? await boardModule.inboxNotes() : []
  const board = claimed || waiting.length ? { problems: claimed?.problems ?? [], notes: [...claimed?.notes ?? [], ...waiting] } : null
  const baseDraft = changed.some(isBase) || /^base\/[^/]+-next$/.test(git('branch', '--show-current'))
  const draftOnly = draft()
  // The doctor for each module the branch changes (about 5 s each), once the contract check passed. A draft may still owe
  // release evidence the doctor counts, so a --draft run leaves it to the run without --draft. The board was checked above.
  const doctored = !python && !dirty.length && !behind && checkPassed && !regenerated.length && !draftOnly ? changedModules(changed, folder => existsSync(resolve(root, folder))) : []
  const doctorFailed = doctored.filter(args => spawnSync(process.execPath, [npmCli, 'run', 'module:doctor', '--', ...args, '--base', base],
    { cwd: root, stdio: 'inherit', env: { ...process.env, MODWERK_BOARD: 'off' } }).status !== 0)
  const description = body === null ? null : descriptionProblems(body, { draft: argv.includes('--draft'), files: branchFiles(git, base) })
  const branch = git('branch', '--show-current')
  let pushUrl = ''
  try { pushUrl = git('remote', 'get-url', remote) } catch { /* no remote */ }
  const verdict = readiness({
    python, baseDraft, draftOnly, dirty, behind, conflicts, remote, target, regenerated, checkPassed, rerun: rerunCommand({ base, part }), author, scope, changed, guideEdits,
    gateEdits: gateEdits(changed), baseEdits: baseEdits(changed), instrument: instrumentFiles(changed), compiled, board, description,
    releaseNotes: releaseBranchNotes(branch, changed), forkNote: forkVisibilityNote(pushUrl), doctorFailed,
  })
  console.log('')
  for (const line of verdict.problems) console.log('✗ ' + line)
  // Once the work is ready, the agent reviews its session and asks whether to share it with the owner (docs/AGENT_SESSIONS.md), unless the developer said never.
  if (verdict.ok) { const sharing = await import('./agent-session.mjs'), preference = await sharing.readPreference(); verdict.notes.push(sharing.reviewLine); if (preference !== 'never') verdict.notes.push(sharing.sharingLine(preference)) }
  if (verdict.ok && !full) verdict.notes.unshift('Full Vitest and the SDK suite did not run here: CI runs them on the push, so watch it until green. npm run pr:ready -- --full (or npm run check) runs them on this computer first.')
  for (const line of verdict.notes) console.log('· ' + line)
  console.log(!verdict.ok ? 'Not ready yet.' : draftOnly ? 'Ready as a draft: missing release evidence is listed above as a warning. Run pr:ready without --draft before you mark it ready for review.' : verdict.baseDraft ? 'Ready to update the cumulative base draft.' : verdict.instrument
    ? 'Ready: local checks passed. Once unit results for the exact build are recorded, mark the draft ready on GitHub and verify its status.'
    : 'Ready: local checks passed. Push the checked commit; once its checks have started (gh pr checks <URL>), mark any draft ready on GitHub, and verify its status. A ready sent with the push can leave only the draft\'s run, which module-pr-ok then fails.')
  return verdict.ok ? 0 : 1
}

async function authorScope(root, git, base, head, login) {
  const { inspectAuthorUpdate } = await import('./author-update-git.mjs')
  const registry = JSON.parse(git('show', base + ':.github/module-authors.json'))
  const id = registry.accounts?.[login.toLowerCase()]
  if (!id) return { error: login + ' is not in .github/module-authors.json on main' }
  try { return inspectAuthorUpdate(root, base, head, { login, id, type: 'User' }) }
  catch (error) { return { error: error.message } }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await main(process.argv.slice(2))
  } catch (error) { console.error(error.message); process.exitCode = 1 }
}
