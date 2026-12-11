import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const script = join(import.meta.dirname, 'build-modules-isolated.sh'), image = 'sha256:' + 'a'.repeat(64)
const folders = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

// A committed checkout with one catalogued module, a bin folder for stand-ins and a place for the output.
function fixture({ catalog = '1.0.0', manifest = '1.0.0' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'isolated-build-')); folders.push(root)
  const repo = join(root, 'repo'), bin = join(root, 'bin'), git = (...args) => execFileSync('git', args, { cwd: repo })
  mkdirSync(join(repo, 'sdk/octatrack/modules/a'), { recursive: true }); mkdirSync(join(repo, 'sdk/octabam')); mkdirSync(bin)
  writeFileSync(join(repo, 'sdk/octabam/README.md'), '')
  writeFileSync(join(repo, 'sdk/catalog.json'), JSON.stringify({ modules: [{ id: 'a', version: catalog }] }))
  writeFileSync(join(repo, 'sdk/octatrack/modules/a/octamod.module.json'), JSON.stringify({ version: manifest }))
  git('init', '-q'); git('add', '-A'); git('-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture')
  return { root, repo, bin, output: join(root, 'out') }
}
const run = (fix, args, PATH) => spawnSync('/bin/bash', [script, fix.repo, ...args], { encoding: 'utf8', env: { HOME: fix.root, PATH } })
// A docker that answers info with DOCKER_INFO's status and records what it was asked to run.
function docker(fix, info) {
  writeFileSync(join(fix.bin, 'docker'), `#!/bin/sh\n[ "$1" = info ] && exit ${info}\necho "$@" > "${join(fix.root, 'docker-run')}"\n`)
  chmodSync(join(fix.bin, 'docker'), 0o755)
  return fix.bin + ':' + process.env.PATH
}

describe.skipIf(process.platform === 'win32')('build-modules-isolated.sh', () => {
  it('lists every precondition problem in one run: tag, output, dirty tree, stale version and no Docker', () => {
    const fix = fixture({ catalog: '1.1.0', manifest: '1.0.0' })
    writeFileSync(join(fix.repo, 'untracked.txt'), 'x'); mkdirSync(fix.output)
    // Only git and node on PATH, so no Docker is found however this computer is set up.
    for (const tool of ['git', 'node']) symlinkSync(tool === 'node' ? process.execPath : execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim(), join(fix.bin, tool))
    const result = run(fix, [fix.output, 'modwerk-source-tools'], fix.bin)
    expect(result.status).toBe(2)
    const lines = result.stderr.trim().split('\n')
    expect(lines[0]).toBe('The isolated build cannot start:')
    expect(lines.slice(1).map(line => line.split(/[:.]/)[0])).toEqual(['- Use the immutable Docker image ID, not a mutable tag', '- Output already exists', '- The release checkout must be clean', '- Stale catalog module version', '- Docker is not installed'])
    expect(result.stderr).toContain('pins a 1.1.0 but its manifest says 1.0.0')
    expect(result.stderr).toContain('brew install --cask docker-desktop in your own Terminal')
  })

  it('names a Docker that is installed but not running, and builds once every precondition holds', () => {
    const fix = fixture()
    const stopped = run(fix, [fix.output, image], docker(fix, 1))
    expect(stopped.status).toBe(2)
    expect(stopped.stderr).toBe('The isolated build cannot start:\n- Docker is installed but not running: open Docker (or colima start) and run this again.\n')
    const built = run(fix, [fix.output, image], docker(fix, 0))
    expect(built.stderr).toBe('')
    expect(built.status).toBe(0)
    expect(readFileSync(join(fix.root, 'docker-run'), 'utf8')).toContain(image + ' python3 -B scripts/build-module-packages.py')
    expect(readFileSync(join(fix.root, 'docker-run'), 'utf8')).toContain('--env GIT_CONFIG_KEY_0=safe.directory --env GIT_CONFIG_VALUE_0=/source')
  })
})
