import { spawnSync, execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const runner = fileURLToPath(new URL('../../scripts/check.mjs', import.meta.url))

function check(failure = '', buildOnly = false, args: string[] = []) {
  const folder = mkdtempSync(join(tmpdir(), 'octamod-check-test.'))
  const log = join(folder, 'scripts.log')
  const npm = join(folder, 'npm.mjs')
  writeFileSync(npm, `
    import { appendFileSync } from 'node:fs'
    const name = process.argv[3]
    appendFileSync(process.env.CHECK_TEST_LOG, name + '\\n')
    process.exitCode = process.env.CHECK_TEST_FAIL === name ? 1 : 0
  `)
  try {
    const result = spawnSync(process.execPath, [runner, ...(buildOnly ? ['--build'] : []), ...args], {
      encoding: 'utf8',
      env: { ...process.env, npm_execpath: npm, CHECK_TEST_LOG: log, CHECK_TEST_FAIL: failure, MODWERK_SLOTS: '0' },
    })
    return { ...result, scripts: readFileSync(log, 'utf8').trim().split('\n') }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

it('writes the uncommitted module list and changelog before anything reads them', () => {
  const result = check('prepare')
  expect(result.status).toBe(1)
  expect(result.scripts).toEqual(['prepare'])
})

it('rejects a stale catalog before generation or any dependent check can run', () => {
  const result = check('modules:check')
  expect(result.status).toBe(1)
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check'])
  // Release-note problems are reported in the same run, not one push later.
  expect(result.stdout).toContain('Module changelogs:')
})

it('refuses a cross-compatibility clash before generation or any dependent check can run', () => {
  const result = check('modules:compat')
  expect(result.status).toBe(1)
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check', 'elekloader:check', 'modules:compat', 'modules:pairs'])
})

it.each(['sdk:check', 'lint', 'test', 'build:bundle', ''])('keeps every independent check mandatory and waits for all results (failure: %s)', failure => {
  const result = check(failure)
  expect(result.status).toBe(failure ? 1 : 0)
  expect(result.scripts.slice(0, 10)).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check', 'elekloader:check', 'modules:compat', 'modules:pairs', 'licenses:generate', 'machines:generate', 'modules:generate'])
  expect(result.scripts.slice(10, -1).sort()).toEqual(['build:bundle', 'lint', 'sdk:check', 'test', 'typecheck'])
  expect(result.scripts.indexOf('build:bundle')).toBeGreaterThan(result.scripts.indexOf('typecheck'))
  expect(result.scripts.indexOf('sdk:check')).toBeGreaterThan(result.scripts.indexOf('test'))
  // The module doctor's draft test copies a draft under sdk/octatrack/modules/, so it runs alone once the parallel stage is done.
  expect(result.scripts.at(-1)).toBe('test')
})

it('runs as CI\'s parallel parts, which together start every script of the whole check once', () => {
  const whole = check().scripts, generate = ['prepare', 'licenses:generate', 'machines:generate', 'modules:generate']
  const contract = check('', false, ['--part', 'contract']).scripts, sdk = check('', false, ['--part', 'sdk']).scripts, shard = check('', false, ['--part', 'test:1/2']).scripts
  expect(sdk).toEqual([...generate, 'sdk:check'])
  expect(shard).toEqual([...generate, 'test'])
  // The contract part keeps the draft doctor's own test run, last; the shards carry the other.
  expect(contract.filter(name => name === 'test')).toEqual(['test'])
  expect(contract.at(-1)).toBe('test')
  expect([...contract, 'sdk:check', 'test'].sort()).toEqual([...whole].sort())
})

it('refuses stale or unflagged native pairs before generation or any dependent check can run', () => {
  const result = check('modules:pairs')
  expect(result.status).toBe(1)
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check', 'elekloader:check', 'modules:compat', 'modules:pairs'])
})

it('prevents bundling on a type error while finishing the other checks', () => {
  const result = check('typecheck')
  expect(result.status).toBe(1)
  expect(result.scripts).not.toContain('build:bundle')
  expect(result.scripts).toContain('test')
  expect(result.scripts).toContain('lint')
  expect(result.scripts).toContain('sdk:check')
})

it('builds through the same generation, typecheck and bundling gates', () => {
  const result = check('', true)
  expect(result.status).toBe(0)
  expect(result.scripts).toEqual(['prepare', 'licenses:generate', 'machines:generate', 'modules:generate', 'typecheck', 'build:bundle'])
  const failure = check('modules:generate', true)
  expect(failure.status).toBe(1)
  expect(failure.scripts).toEqual(['prepare', 'licenses:generate', 'machines:generate', 'modules:generate'])
})

it('rejects stale licence notices before generation can overwrite them', () => {
  const result = check('licenses:check')
  expect(result.status).toBe(1)
  // The stage's other checks still run, so one PR run names every stale file.
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check'])
  const failure = check('licenses:generate', true)
  expect(failure.status).toBe(1)
  expect(failure.scripts).toEqual(['prepare', 'licenses:generate'])
})


function documentationCheck(missingNotes = false, failure = '', changelogEntry = '') {
  const folder = mkdtempSync(join(tmpdir(), 'modwerk-doc-check.'))
  const scripts = join(folder, 'scripts'), log = join(folder, 'scripts.log'), npm = join(folder, 'npm.mjs')
  mkdirSync(scripts)
  const scope = new URL('../../scripts/change-scope.mjs', import.meta.url).href
  const changelogs = new URL('../../scripts/module-changelogs.mjs', import.meta.url).href
  const application = new URL('../../scripts/changelog.mjs', import.meta.url).href
  const docs = new URL('../../scripts/docs.mjs', import.meta.url).href
  const ready = new URL('../../scripts/pr-ready.mjs', import.meta.url).href
  const slots = new URL('../../scripts/machine-slots.mjs', import.meta.url).href
  writeFileSync(join(scripts, 'check.mjs'), readFileSync(runner, 'utf8').replace("'./change-scope.mjs'", JSON.stringify(scope)).replace("'./module-changelogs.mjs'", JSON.stringify(changelogs)).replace("'./changelog.mjs'", JSON.stringify(application)).replace("'./docs.mjs'", JSON.stringify(docs)).replace("'./pr-ready.mjs'", JSON.stringify(ready)).replace("'./machine-slots.mjs'", JSON.stringify(slots)))
  writeFileSync(npm, `import { appendFileSync } from 'node:fs'; appendFileSync(process.env.CHECK_TEST_LOG, process.argv[3] + '\\n'); process.exitCode = process.env.CHECK_TEST_FAIL === process.argv[3] ? 1 : 0`)
  mkdirSync(join(folder, 'src/catalog'), { recursive: true })
  mkdirSync(join(folder, 'src/community/module-changelogs'), { recursive: true })
  writeFileSync(join(folder, 'src/catalog/module-documents.json'), JSON.stringify({ modules: [{ id: 'euclid', version: '1.0.0' }] }))
  writeFileSync(join(folder, 'src/catalog/machine-modules.json'), JSON.stringify({ modules: [] }))
  if (!missingNotes) writeFileSync(join(folder, 'src/community/module-changelogs/euclid.json'), JSON.stringify([{ version: '1.0.0', date: '2026-10-07', changes: ['Correct the clock reset during playback.'] }]))
  const git = (...args: string[]) => execFileSync('git', args, { cwd: folder, stdio: 'pipe' })
  try {
    git('init'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.com')
    writeFileSync(join(folder, 'README.md'), 'Old'); writeFileSync(join(folder, 'CHANGELOG.md'), '# Application changelog\n\n## 22 October 2026\n\n- Old.\n')
    git('add', '.'); git('commit', '-m', 'base')
    writeFileSync(join(folder, 'README.md'), 'Better')
    if (changelogEntry) writeFileSync(join(folder, 'CHANGELOG.md'), '# Application changelog\n\n## 23 October 2026\n\n- ' + changelogEntry + '\n\n## 22 October 2026\n\n- Old.\n')
    if (!missingNotes) {
      const notesPath = join(folder, 'src/community/module-changelogs/euclid.json')
      writeFileSync(notesPath, readFileSync(notesPath, 'utf8').replace('Correct the clock reset during playback.', 'Documentation-only: clarify the playback reset guide.'))
    }
    const result = spawnSync(process.execPath, [join(scripts, 'check.mjs'), '--base', 'HEAD'], {
      encoding: 'utf8', env: { ...process.env, npm_execpath: npm, CHECK_TEST_LOG: log, CHECK_TEST_FAIL: failure, MODWERK_SLOTS: '0' },
    })
    return { ...result, scripts: readFileSync(log, 'utf8').trim().split('\n') }
  } finally { rmSync(folder, { recursive: true, force: true }) }
}

it('checks documentation without starting the full application suite, build or generators', () => {
  const result = documentationCheck()
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toContain('Documentation check passed')
  expect(result.stdout).toContain('Module changelogs: 1 modules, 1 releases')
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check', 'board', 'sdk:imports:check', 'test'])
})

it('catches imported-source drift before a documentation PR can reach publication', () => {
  const result = documentationCheck(false, 'sdk:imports:check')
  expect(result.status).toBe(1)
  expect(result.stdout).toContain('Documentation check FAILED')
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check', 'board', 'sdk:imports:check'])
})

it('runs the catalogue tests that read Markdown, so a prose-only change cannot break main unseen', () => {
  const result = documentationCheck(false, 'test')
  expect(result.status).toBe(1)
  expect(result.stdout).toContain('Documentation check FAILED')
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check', 'board', 'sdk:imports:check', 'test'])
})

it('requires current-version release notes even on the documentation-only validation path', () => {
  const result = documentationCheck(true)
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('Missing release notes for euclid v1.0.0')
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check'])
})

it('sends a new application changelog entry to its own file instead of CHANGELOG.md', () => {
  const result = documentationCheck(false, '', 'A fix.')
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('changelog/<YYYY-MM-DD>-<topic>.md')
})
