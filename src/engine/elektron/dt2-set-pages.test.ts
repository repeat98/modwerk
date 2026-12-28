// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it, vi } from 'vitest'
import { dt2Set } from './dt2-link'
import { pack7, u32 } from './link-wire'

function page(total: number, generation: number, ids: number[]) {
  const bytes = new Uint8Array(8 + ids.length * 24)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, total)
  view.setUint32(4, (generation << 16) | (total << 8) | 6)
  ids.forEach((id, i) => {
    view.setUint32(8 + i * 24, id)
    bytes.set([1, 1, 0, 0, id], 12 + i * 24)
  })
  return Uint8Array.from(pack7(bytes))
}

it.each([
  ['a replacement during the read', page(4, 8, [4])],
  ['a shorter list', page(3, 7, [])],
  ['a longer list', page(5, 7, [4, 5])],
  ['an ID already seen', page(4, 7, [2])],
  ['a short reply', page(4, 7, [])],
])('rejects a partial Digitakt II inventory after %s', async (_, next) => {
  const call = vi.fn().mockResolvedValueOnce(page(4, 7, [1, 2, 3])).mockResolvedValueOnce(next)
  await expect(dt2Set(call)).rejects.toThrow()
})

it('discards a lost second page and starts again from slot zero', async () => {
  const call = vi.fn()
    .mockResolvedValueOnce(page(4, 7, [1, 2, 3])).mockResolvedValueOnce(null)
    .mockResolvedValueOnce(page(3, 8, [3, 1, 4]))
  expect(await dt2Set(call)).toBeNull()
  expect((await dt2Set(call))?.map(row => row.id)).toEqual(['00000003', '00000001', '00000004'])
  expect(call.mock.calls).toEqual([[0x35, u32(0)], [0x35, u32(3)], [0x35, u32(0)]])
})
