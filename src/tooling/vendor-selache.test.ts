import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

// Selache is vendored unchanged at Jakob Kastelic's upstream commit; sdk/imports/selache-e672ba3.json is its pin.
// sdk:imports:check verifies every recorded file; this test also refuses a file added to the folder or one gone from it.
const root = fileURLToPath(new URL('../../', import.meta.url))
const folder = 'vendor/selache'
const record = JSON.parse(readFileSync(join(root, 'sdk/imports/selache-e672ba3.json'), 'utf8')) as {
  repository: string, revision: string, license: string, leftOut: { path: string }[],
  files: { from: string, to: string, sourceGitBlob: string, sha256: string }[],
}
// Build output a local cargo build or libsel's Makefile leaves behind; Selache's own .gitignore keeps it out of Git.
const buildOutput = new Set(['target', 'build', '__pycache__', '.claude', '.codex'])

function vendoredFiles(path = folder): string[] {
  return readdirSync(join(root, path), { withFileTypes: true }).flatMap(entry => {
    const child = path + '/' + entry.name
    if (entry.isDirectory()) return buildOutput.has(entry.name) ? [] : vendoredFiles(child)
    return entry.name.endsWith('.swp') || entry.name === 'platform.info' ? [] : [child]
  })
}

it('pins Jakob Kastelic\'s upstream Selache, not a fork, without its test corpus', () => {
  expect(record.repository).toBe('https://github.com/js216/selache')
  expect(record.revision).toBe('e672ba3f183a99ae5aa4d50b1738de82541fa65d')
  expect(record.license).toBe('GPL-3.0-only AND MIT')
  expect(record.leftOut.map(item => item.path)).toEqual(['xtest/'])
  for (const file of record.files) {
    expect(file.to).toBe(folder + '/' + file.from)
    expect(file.from.startsWith('xtest/') || file.from.split('/').some(part => buildOutput.has(part))).toBe(false)
    expect(file.sourceGitBlob).toMatch(/^[0-9a-f]{40}$/)
  }
})

it('holds exactly the recorded files, byte for byte', () => {
  expect(vendoredFiles().sort()).toEqual(record.files.map(file => file.to).sort())
  const changed = record.files.filter(file => createHash('sha256').update(readFileSync(join(root, file.to))).digest('hex') !== file.sha256)
  expect(changed.map(file => file.to)).toEqual([])
})
