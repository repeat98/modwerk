import { describe, expect, it } from 'vitest'
import { dt2Modules, dt2Set, parseDt2Ident } from './dt2-link'
import { pack7, u32 } from './link-wire'
import type { McCall } from './mc-link'

const be = (v: number) => [v >>> 24 & 0xff, v >>> 16 & 0xff, v >>> 8 & 0xff, v & 0xff]

describe('the Digitakt II link', () => {
  it('gets counters without fetching live names, even with fourteen installed effects', async () => {
    const rows = Array.from({ length: 14 }, (_, i) => ({ id: String(i), on: i !== 4, live: i !== 4, sha: 'aa'.repeat(16) }))
    const result = await dt2Modules(async (cmd, body) => {
      expect(cmd).toBe(0x33)
      expect(body).toEqual(u32(255))
      return Uint8Array.from(pack7(Uint8Array.from([...be(12000), ...be(9000), ...be(0), ...be(13), 77, 87, 73, 0])))
    }, rows)
    expect(result).toMatchObject({ free: 12000, largest: 9000, active: 13 })
    expect(result?.modules.map(m => m.id)).toEqual(rows.filter(row => row.live).map(row => row.id))
  })
  it('reads the base version as the twentieth ident word, and none from an older base', () => {
    const words = (n: number) => Uint8Array.from(Array.from({ length: n }, (_, i) => u32(i === 19 ? 0x00020a03 : 0)).flat())
    expect(parseDt2Ident(words(20)).baseVersion).toBe('2.10.3')
    expect(parseDt2Ident(words(19)).baseVersion).toBeNull()
  })

  it('reads the set three modules a reply, with an empty hash for one on trial', async () => {
    const modules = [0xa0, 0xa1, 0xa2, 0xa3].map((id, i) => [...be(id), i === 2 ? 0 : 1, i === 2 ? 0 : 1, 0, 0,
      ...Array.from({ length: 16 }, (_, b) => i === 3 ? 0 : 16 * i + b)])
    const asked: number[] = []
    const call = (async (cmd: number, body: number[] = []) => {
      expect(cmd).toBe(0x35)
      const first = body[0] ?? 0
      asked.push(first)
      return Uint8Array.from(pack7(Uint8Array.from([...be(4), ...be(0x00070102), ...modules.slice(first, first + 3).flat()])))
    }) as McCall
    const set = await dt2Set(call)
    expect(asked).toEqual([0, 3])
    expect(set?.map(m => [m.id, m.on, m.live])).toEqual([['000000a0', true, true], ['000000a1', true, true], ['000000a2', false, false], ['000000a3', true, true]])
    expect(set?.[0].sha).toBe('000102030405060708090a0b0c0d0e0f')
    expect(set?.[3].sha).toBe('')
  })
})
