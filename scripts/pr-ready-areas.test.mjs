import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { missingCheckAreas } from './pr-ready.mjs'

it('catches new paths before push, including staged renames, using the existing ownership rules', async () => {
  const root = mkdtempSync(join(tmpdir(), 'modwerk-new-paths-'))
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=' + join(root, '.git', 'unused-hooks'), ...args],
    { cwd: root, stdio: 'pipe', encoding: 'utf8' }).trimEnd()
  try {
    git('init', '-q', '--initial-branch=main')
    writeFileSync(join(root, 'guide.md'), 'before')
    git('add', 'guide.md')
    git('commit', '-qm', 'base')
    const base = git('rev-parse', 'HEAD')
    writeFileSync(join(root, 'untracked.txt'), '')
    writeFileSync(join(root, '.gitignore'), '') // explicitly in FULL
    git('add', '.gitignore')
    git('mv', 'guide.md', 'missing area.txt')
    expect(await missingCheckAreas(git, base)).toEqual(['missing area.txt'])
    git('commit', '-qm', 'renamed')
    expect(await missingCheckAreas(git, base)).toEqual(['missing area.txt'])
    git('mv', 'missing area.txt', 'new guide.md')
    expect(await missingCheckAreas(git, base)).toEqual([])
  } finally { rmSync(root, { recursive: true, force: true }) }
})
