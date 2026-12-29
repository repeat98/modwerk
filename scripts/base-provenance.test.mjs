// SPDX-License-Identifier: GPL-3.0-or-later
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const record = name => JSON.parse(readFileSync('sdk/imports/' + name + '.json', 'utf8'))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

// Check the path at the advertised commit. A matching file in today's checkout can hide a broken URL.
function checkSource(commit, path, digest) {
  expect(commit).toMatch(/^[a-f0-9]{40}$/)
  const blob = execFileSync('git', ['cat-file', 'blob', commit + ':' + path], { maxBuffer: 8 * 1024 * 1024 })
  expect(sha(blob), commit + ':' + path).toBe(digest)
}

const releases = [
  'elekloader-modwerk-base-analog-rytm-mkii-2026-11-06',
  'elekloader-modwerk-base-model-cycles-2026-12-01-full-lock-file',
  'modwerk-base-digitakt-ii-2026-12-13-usb-fx',
]
const shallow = execFileSync('git', ['rev-parse', '--is-shallow-repository'], { encoding: 'utf8' }).trim() === 'true'
for (const name of releases) {
  it('pins the packaged bytes in ' + name, () => {
    const { cores } = record(name)
    expect(cores.length).toBeGreaterThan(0)
    for (const { file, source, sha256 } of cores) {
      expect(source.repo).toBe('repeat98/modwerk')
      expect(source.path).toBe('sdk/imports/packages/' + file.replace(/-[a-f0-9]{8}\.elemod$/, '') + '/' + file)
      expect(sha(readFileSync(source.path))).toBe(sha256)
      if (!shallow) checkSource(source.commit, source.path, sha256)
    }
  })
}

it.skipIf(shallow)('matches the four Octatrack files at import, before core-ot was replaced', () => {
  const { files, importCommit } = record('core-ot-source-3b31ef3')
  expect(files.map(entry => entry.from).sort()).toEqual(['bus.s', 'core-ot.s', 'gate.s', 'mod.json'].map(file => 'mods/core-ot/' + file))
  for (const { to, sha256 } of files) checkSource(importCommit, to, sha256)
})
