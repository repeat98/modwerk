// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it, vi } from 'vitest'
import type { Built } from '../elektron/builder-protocol.ts'
import { buildLogText } from '../elektron/builder-steps.ts'
import { sha } from '../elektron/bytes.ts'
import { preflightBuiltFile } from './digi-preflight.ts'
import { finishDt2Report } from './dt2-build-report.ts'

const compose = vi.hoisted(() => vi.fn())
vi.mock('./dt2-render-build.ts', () => ({ composeDt2MachineBuild: compose }))

function file(name: string, text: string) {
  const bytes = new TextEncoder().encode(text)
  return { name, path: name, data: bytes.buffer, bytes: bytes.length, sha256: sha(bytes) }
}

it('reports the final image and original stock sections after sound-chip composition', async () => {
  const image = file('base.syx', 'controller')
  const map = file('base.syx.map.json', '{}')
  const manifest = file('base.syx.json', JSON.stringify({ map: map.name, output: { path: image.path, messages: 1 } }))
  const result: Built = {
    ok: true, files: [image, map, manifest], seconds: 1, log: [[1, 'verified: sections 2, 7, byte for byte']],
    device: 'digitakt-mk2', os: '1.17', sha256: image.sha256, bytes: image.bytes, version: 'test', mods: [], recovery: '',
  }
  const final = file(image.name, 'controller and sound chip')
  const section = { stored: 4, stored_sha256: 'section', stock: true }
  compose.mockResolvedValueOnce({
    output: new Uint8Array(final.data),
    facts: { buildSha256: final.sha256, unchangedSections: [2], flashHeadroom: 45 },
    verified: { messages: 2, flash_end: '0x123456', flash_headroom: 45, sections: new Map([['2', section], ['7', section]]) },
  })
  const checked = await preflightBuiltFile('digitakt-ii', new Blob(), [], result.files)
  expect(checked.composed).toBeDefined()
  finishDt2Report(result, checked.composed!)
  expect(result).toMatchObject({ sha256: final.sha256, bytes: final.bytes, flash_end: '0x123456', headroom: 45, untouched: ['sections 2, byte for byte'] })
  expect(image).toEqual(final)
  expect(map).toEqual(file(map.name, '{}'))
  expect(JSON.parse(new TextDecoder().decode(manifest.data))).toMatchObject({
    map: map.name, output: { path: image.path, messages: 2, bytes: final.bytes, sha256: final.sha256, untouched: result.untouched,
      sections: { '2': section, '7': { ...section, stock: false } } },
  })
  const log = buildLogText({ builder: 'test', device: 'Digitakt II', os: result.os, version: result.version, enabled: [], result })
  for (const f of result.files) expect(log).toContain(f.name + '  ' + f.data.byteLength + ' bytes  sha256 ' + sha(new Uint8Array(f.data)))
  expect(log).toContain('Final image with sound chip verified: sections 2, byte for byte')
})

it('leaves the controller output intact if composition fails', async () => {
  const image = file('base.syx', 'controller')
  compose.mockRejectedValueOnce(new Error('invalid sound-chip part'))
  await expect(preflightBuiltFile('digitakt-ii', new Blob(), [], [image])).rejects.toThrow('invalid sound-chip part')
  expect(image).toEqual(file(image.name, 'controller'))
})
