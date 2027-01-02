import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { checkout, installMatches, resetProblem, staleNote } from './lane.mjs'

const lane = fileURLToPath(new URL('./lane.mjs', import.meta.url))
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

describe('lanes', () => {
  it('warns at session start when the checkout is far behind main or lacks a skill main has', () => {
    expect(staleNote({ behind: 40, mainSkills: ['a'], headSkills: ['a'] })).toBe('')
    expect(staleNote({ behind: 900, mainSkills: ['a'], headSkills: ['a'] })).toMatch(/^This checkout is 900 commits behind origin\/main: .*npm run lane/)
    expect(staleNote({ behind: 3, mainSkills: ['a', 'modwerk-ot'], headSkills: ['a'] })).toContain('it lacks /modwerk-ot.')
  })
  const lock = { packages: { '': { name: 'modwerk' }, 'node_modules/a': { version: '1.0.0' }, 'node_modules/@esbuild/darwin-arm64': { version: '0.25.0', optional: true } } }

  it('borrows an install only when it is the install of the same lock file', () => {
    expect(installMatches(lock, { packages: { 'node_modules/a': { version: '1.0.0' } } })).toBe(true)
    expect(installMatches(lock, { packages: { 'node_modules/a': { version: '1.0.1' } } })).toBe(false)
    expect(installMatches(lock, { packages: {} })).toBe(false)
    expect(installMatches(lock, { packages: { 'node_modules/a': { version: '1.0.0' }, 'node_modules/b': { version: '2.0.0' } } })).toBe(false)
    expect(installMatches(lock, null)).toBe(false)
  })

  it('never resets a worktree with uncommitted or unpushed work', () => {
    expect(resetProblem({ dirty: false, unpushed: 0 })).toBe(null)
    expect(resetProblem({ dirty: true, unpushed: 0 })).toMatch(/uncommitted/)
    expect(resetProblem({ dirty: false, unpushed: 2 })).toMatch(/2 commit\(s\) that are on no remote/)
  })

  it('prunes only clean worktrees whose commits are on a remote, and only with --yes', () => {
    const top = mkdtempSync(join(tmpdir(), 'lanes-')), remote = join(top, 'remote.git'), clone = join(top, 'clone')
    git(top, 'init', '--quiet', '--bare', '-b', 'main', remote)
    git(top, 'clone', '--quiet', remote, clone)
    writeFileSync(join(clone, 'a'), '1'); git(clone, 'add', 'a'); git(clone, 'commit', '--quiet', '-m', 'one'); git(clone, 'push', '--quiet', 'origin', 'main')
    const at = name => join(clone, '.claude', 'worktrees', name)
    for (const name of ['pushed', 'dirty', 'local']) git(clone, 'worktree', 'add', '--quiet', '--detach', at(name), 'origin/main')
    writeFileSync(join(at('dirty'), 'b'), 'uncommitted')
    writeFileSync(join(at('local'), 'a'), '2'); git(at('local'), 'commit', '--quiet', '-am', 'local only')
    const run = (...args) => spawnSync(process.execPath, [lane, ...args], { cwd: clone, encoding: 'utf8' }).stdout
    const listed = run('prune')
    expect(listed).toMatch(/remove {2}.*pushed/)
    expect(listed).toMatch(/keep .*dirty \(it has uncommitted changes/)
    expect(listed).toMatch(/keep .*local \(it has 1 commit\(s\) that are on no remote/)
    expect(existsSync(at('pushed'))).toBe(true)
    run('prune', '--yes')
    expect(existsSync(at('pushed'))).toBe(false)
    expect(existsSync(at('dirty')) && existsSync(at('local'))).toBe(true)
    rmSync(top, { recursive: true, force: true })
  })

  it('reopens a branch this clone already has where it stands, and never moves it', () => {
    const top = mkdtempSync(join(tmpdir(), 'lanes-')), remote = join(top, 'remote.git'), clone = join(top, 'clone')
    git(top, 'init', '--quiet', '--bare', '-b', 'main', remote)
    git(top, 'clone', '--quiet', remote, clone)
    const commit = (cwd, file) => { writeFileSync(join(cwd, file), file); git(cwd, 'add', file); git(cwd, 'commit', '--quiet', '-m', file) }
    commit(clone, 'a'); git(clone, 'push', '--quiet', 'origin', 'main')
    const at = name => join(clone, '.claude', 'worktrees', name), target = 'origin/main', head = (cwd, ref = 'HEAD') => git(cwd, 'rev-parse', ref).trim()
    expect(checkout(clone, at('one'), { branch: 'work', target })).toBe('is at origin/main on work')
    commit(at('one'), 'b'); git(at('one'), 'push', '--quiet', 'origin', 'work')
    const work = head(at('one'))
    git(clone, 'worktree', 'remove', at('one')) // as tidy does on a low disk
    commit(clone, 'c'); git(clone, 'push', '--quiet', 'origin', 'main')
    expect(() => checkout(clone, at('one'), { branch: 'work', base: target, target })).toThrow(/Leave out --base/)
    expect(existsSync(at('one'))).toBe(false)
    expect(checkout(clone, at('one'), { branch: 'work', target })).toMatch(/your branch work as you left it/)
    expect([head(at('one')), head(clone, 'work'), git(at('one'), 'branch', '--show-current').trim()]).toEqual([work, work, 'work'])
    // A clean lane on something else changes to it; one with uncommitted work is left alone, and so is a branch open elsewhere.
    expect(checkout(clone, at('two'), { target })).toBe('is at origin/main')
    expect(() => checkout(clone, at('two'), { branch: 'work', target })).toThrow()
    git(clone, 'worktree', 'remove', at('one'))
    writeFileSync(join(at('two'), 'd'), 'uncommitted')
    expect(() => checkout(clone, at('two'), { branch: 'work', target })).toThrow(/uncommitted/)
    rmSync(join(at('two'), 'd'))
    checkout(clone, at('two'), { branch: 'work', target })
    expect(head(at('two'))).toBe(work)
    rmSync(top, { recursive: true, force: true })
  })

  it('tidies a low disk of only the pushed worktrees nobody used for a day', () => {
    const top = mkdtempSync(join(tmpdir(), 'lanes-')), remote = join(top, 'remote.git'), clone = join(top, 'clone')
    git(top, 'init', '--quiet', '--bare', '-b', 'main', remote)
    git(top, 'clone', '--quiet', remote, clone)
    writeFileSync(join(clone, 'a'), '1'); git(clone, 'add', 'a'); git(clone, 'commit', '--quiet', '-m', 'one'); git(clone, 'push', '--quiet', 'origin', 'main')
    const at = name => join(clone, '.claude', 'worktrees', name)
    const old = ['old', 'old-dirty', 'squashed', 'unpushed']
    for (const name of ['fresh', ...old]) git(clone, 'worktree', 'add', '--quiet', '--detach', at(name), 'origin/main')
    writeFileSync(join(at('old-dirty'), 'b'), 'uncommitted')
    // squashed: its commit is on no remote, but main got the same change as another commit (a squash merge, branch deleted)
    for (const [name, file] of [['squashed', 'c'], ['unpushed', 'd']]) { writeFileSync(join(at(name), file), name); git(at(name), 'add', file); git(at(name), 'commit', '--quiet', '-m', name) }
    writeFileSync(join(clone, 'c'), 'squashed'); git(clone, 'add', 'c'); git(clone, 'commit', '--quiet', '-m', 'Squash (#1)'); git(clone, 'push', '--quiet', 'origin', 'main')
    const dayAgo = new Date(Date.now() - 25 * 3600e3)
    for (const name of old) for (const file of ['HEAD', 'index', 'logs/HEAD']) utimesSync(join(clone, '.git', 'worktrees', name, file), dayAgo, dayAgo)
    const tidy = below => spawnSync(process.execPath, [lane, 'tidy'], { cwd: clone, encoding: 'utf8', env: { ...process.env, MODWERK_TIDY_BELOW_GB: below } }).stdout
    expect(tidy('0')).toBe('') // enough space: nothing to do
    expect(existsSync(at('old'))).toBe(true)
    expect(tidy('1000000')).toMatch(/removed .*old\b[\s\S]*Still only/)
    expect(existsSync(at('old')) || existsSync(at('squashed'))).toBe(false)
    expect(existsSync(at('fresh')) && existsSync(at('old-dirty')) && existsSync(at('unpushed'))).toBe(true)
    rmSync(top, { recursive: true, force: true })
  })
})
