// SPDX-License-Identifier: GPL-3.0-or-later
import { crc32 } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { DT2_RUN } from '../elektron/dt2-base.ts'
import { DT2_PIN } from '../elektron/dt2-base-catalog.ts'
import { ELE3_DEVICES, mainImage, readEle3Syx } from '../elektron/ele3.ts'
import { rytmSetIdentity } from '../elektron/rytm-link.ts'
import { dt2ControllerBlock, linkDt2Image } from './dt2-link.ts'

const start = ELE3_DEVICES['digitakt-ii'].mainLoad
const image = Uint8Array.from({ length: 64 }, (_, n) => n)
it('counts the entire linked controller and excludes the surrounding bytes', () => {
  const block = dt2ControllerBlock(image, { run_load: start + 16, ddr: [0x1000, 0x1020] })
  expect(block).toEqual(image.slice(16, 48))
})

it.each([[-1, 16], [0, -1], [1, 0], [1, 64], [0.5, 16], [1, NaN]])('rejects invalid controller bounds at %i for %i bytes', (offset, bytes) => {
  expect(() => dt2ControllerBlock(image, { run_load: start + offset, ddr: [0, bytes] })).toThrow(/outside/)
})

const stock = process.env.MODWERK_DT2_STOCK
it.runIf(stock)('matches the release identity and the independent USB image reader', async () => {
  const base = new URL('../../../sdk/imports/packages/modwerk-base-digitakt-ii/' + DT2_PIN.file, import.meta.url)
  const { syx, layout } = await linkDt2Image(new Uint8Array(readFileSync(stock!)), [
    { name: DT2_PIN.file, bytes: new Uint8Array(readFileSync(base)) },
  ], '2.0a')
  expect(layout).toBeDefined()
  const run = dt2ControllerBlock(mainImage(readEle3Syx(syx), ELE3_DEVICES['digitakt-ii']), layout!)
  const identity = { crc: crc32(run), bytes: run.length }
  expect(identity).toEqual(rytmSetIdentity(syx, identity.bytes, 'digitakt-ii'))
  expect(identity).toEqual(DT2_RUN)
}, 30_000)
