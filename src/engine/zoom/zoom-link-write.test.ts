import { describe, expect, it, vi } from 'vitest'
import { fakeEffect, fakeEffectList, fakeZoomPedal, type FakePedalFile } from '../../dev/zoom-pedal-fake'
import { ZoomLink, type MidiAccessLike, type MidiIn } from './zoom-link'
import { LOCAL_IDS, effectInfo, listRecords, listWith, listWithout, localIdFor, withEffectId } from './zoom-protocol'

const pedal = (options: Parameters<typeof fakeZoomPedal>[0] = {}) => {
  const files: FakePedalFile[] = [fakeEffect('DELAY.ZDL', 7, 16, '1.00'), fakeEffect('LOOP.ZDL', 8, 480, '0.03'), fakeEffectList({ 7: ['DELAY.ZDL'], 8: ['LOOP.ZDL'] })]
  return fakeZoomPedal({ files, ...options })
}
const connect = async (fake: ReturnType<typeof fakeZoomPedal>) => { const link = new ZoomLink(() => Promise.resolve(fake.access), 200); await link.connect(); return link }
const list = (fake: ReturnType<typeof fakeZoomPedal>) => listRecords(fake.files.find(f => f.name === 'FLST_SEQ.ZDT')!.data).map(r => r.gid + ':' + r.name)

describe('the effect list', () => {
  it('adds a name at the end of its group and removes it again, keeping 4108 bytes', () => {
    const original = fakeEffectList({ 7: ['DELAY.ZDL'], 8: ['LOOP.ZDL'] }).data
    const added = listWith(original, 8, 'NAM1SMOK.ZDL')
    expect(added).toHaveLength(4108)
    expect(listRecords(added).map(r => r.gid + ':' + r.name)).toEqual(['7:DELAY.ZDL', '8:LOOP.ZDL', '8:NAM1SMOK.ZDL'])
    expect(listWithout(added, 'nam1smok.zdl')).toEqual(original)
    expect(listWithout(original, 'NOPE.ZDL')).toBeUndefined()
    expect(() => listWith(original, 3, 'X.ZDL')).toThrow(/no section for group 3/)
  })
})

// Real timers: a write the fake pedal drops is found by waiting out the link's 200 ms reply timeout, so the failure cases take
// 1-2 s locally and passed 5 s once on a loaded CI runner. They wait on time, not on a hang.
describe('installing and removing over the link', { timeout: 15_000 }, () => {
  it('installs a new effect: the file first, then the effect list, both read back', async () => {
    const fake = pedal(), link = await connect(fake), effect = fakeEffect('NAM1SMOK.ZDL', 8, 900, '0.26', 2000)
    const result = await link.installFile('nam1smok.zdl', effect.data)
    expect(fake.files.find(f => f.name === 'NAM1SMOK.ZDL')?.data).toEqual(effect.data)
    expect(list(fake)).toEqual(['7:DELAY.ZDL', '8:LOOP.ZDL', '8:NAM1SMOK.ZDL'])
    expect(listRecords(result.previousList!).map(r => r.name)).toEqual(['DELAY.ZDL', 'LOOP.ZDL'])   // the list from before, to save
    const writes = fake.sent.filter(m => m[4] === 0x60 && m[5] === 0x20 && m[6] === 0x01).map(m => String.fromCharCode(...m.slice(16, m.indexOf(0, 16))))
    expect(writes).toEqual(['NAM1SMOK.ZDL', 'FLST_SEQ.ZDT'])
    expect(link.getState().status).toBe('ready')
  })
  it('refuses a bad name, a non-effect, a full pedal, Zoom’s own effects and a known clash, and writes nothing then', async () => {
    const fake = pedal({ free: 3000 }), link = await connect(fake)
    await expect(link.installFile('NAMLITE-SMOKEY.ZDL', fakeEffect('X', 8, 901, '0.26').data)).rejects.toThrow(/at most 8/)
    await expect(link.installFile('JUNK.ZDL', Array(2000).fill(1))).rejects.toThrow(/not an effect file/)
    await expect(link.installFile('BIG.ZDL', fakeEffect('BIG.ZDL', 8, 902, '0.26', 4000).data)).rejects.toThrow(/Not enough space/)
    await expect(link.installFile('DLY2.ZDL', fakeEffect('DLY2.ZDL', 7, 17, '1.00').data)).rejects.toThrow(/only added effects/)
    await expect(link.installFile('SPOOL.ZDL', fakeEffect('SPOOL.ZDL', 8, 409, '1.00').data)).rejects.toThrow(/409.*frozen a pedal at boot/)
    expect(fake.sent.some(m => m[4] === 0x60 && (m[5] === 0x23 || (m[5] === 0x20 && m[6] === 0x01)))).toBe(false)
  })
  it('moves an effect whose ID another effect on the pedal has to a local ID, changing only that', async () => {
    const fake = pedal(), link = await connect(fake), effect = fakeEffect('GOOEY.ZDL', 8, 480, '2.00')
    const result = await link.installFile('GOOEY.ZDL', effect.data)
    const to = localIdFor('GOOEY.ZDL', new Set([480]))!
    expect(result.moved).toEqual({ from: 480, to, clash: 'LOOP.ZDL' })
    expect(to).toBeGreaterThanOrEqual(LOCAL_IDS.first)
    expect(to).toBeLessThanOrEqual(LOCAL_IDS.last)
    const written = fake.files.find(f => f.name === 'GOOEY.ZDL')!.data
    expect(effectInfo(written)).toEqual({ gid: 8, fxid: to, version: '2.00' })
    expect(written.flatMap((b, i) => b === effect.data[i] ? [] : [i])).toEqual([0x40, 0x41].filter(i => written[i] !== effect.data[i]))
    expect(list(fake)).toEqual(['7:DELAY.ZDL', '8:LOOP.ZDL', '8:GOOEY.ZDL'])
  })
  it('gives the same file name the same local ID, skips IDs in use or given out before, and stops when none is left', () => {
    const first = localIdFor('GOOEY.ZDL', new Set())!
    expect(localIdFor('gooey.zdl', new Set([480]))).toBe(first)
    const next = localIdFor('GOOEY.ZDL', new Set([first]))!
    expect(next).not.toBe(first)
    expect(localIdFor('GOOEY.ZDL', new Set(), new Set([first]))).toBe(next)
    const all = new Set(Array.from({ length: LOCAL_IDS.last - LOCAL_IDS.first + 1 }, (_, i) => LOCAL_IDS.first + i))
    expect(localIdFor('GOOEY.ZDL', all)).toBeUndefined()
    expect(effectInfo(withEffectId(fakeEffect('X.ZDL', 8, 480, '1.00').data, 1023))).toMatchObject({ gid: 8, fxid: 1023 })
  })
  it('says so when the local IDs are all taken too, and writes nothing', async () => {
    const fake = pedal(), link = await connect(fake), avoid = new Set(Array.from({ length: LOCAL_IDS.last - LOCAL_IDS.first + 1 }, (_, i) => LOCAL_IDS.first + i))
    await expect(link.installFile('GOOEY.ZDL', fakeEffect('GOOEY.ZDL', 8, 480, '2.00').data, { avoid })).rejects.toThrow(/LOOP\.ZDL on the pedal already uses effect ID 8\/480, and every local ID from 958 to 1023 is taken too/)
    expect(fake.sent.some(m => m[4] === 0x60 && m[5] === 0x20 && m[6] === 0x01)).toBe(false)
  })
  it('updates an effect that was moved to a local ID and keeps that ID, so patches still find it', async () => {
    const fake = pedal(), link = await connect(fake)
    const { moved } = await link.installFile('GOOEY.ZDL', fakeEffect('GOOEY.ZDL', 8, 480, '2.00').data)
    const newer = fakeEffect('GOOEY.ZDL', 8, 480, '2.01', 1300)
    expect(await link.installFile('GOOEY.ZDL', newer.data)).toMatchObject({ unchanged: false, moved: { from: 480, to: moved!.to } })
    expect(effectInfo(fake.files.find(f => f.name === 'GOOEY.ZDL')!.data)).toEqual({ gid: 8, fxid: moved!.to, version: '2.01' })
    expect(await link.installFile('GOOEY.ZDL', newer.data)).toMatchObject({ unchanged: true })
  })
  it('takes a new file off the pedal when its install fails, and puts one the effect list doesn’t name into it', async () => {
    const fx = fakeEffect('NEWFX.ZDL', 8, 905, '1.00', 2000)
    for (const failWriteOf of ['FLST_SEQ.ZDT', 'NEWFX.ZDL']) {
      const fake = pedal({ failWriteOf }), link = await connect(fake)
      await expect(link.installFile('NEWFX.ZDL', fx.data)).rejects.toThrow(failWriteOf === 'NEWFX.ZDL' ? /stopped answering/ : /written back/)
      expect(fake.files.some(f => f.name === 'NEWFX.ZDL')).toBe(false)
      expect(list(fake)).toEqual(['7:DELAY.ZDL', '8:LOOP.ZDL'])
      await link.installFile('NEWFX.ZDL', fx.data)
      expect(list(fake)).toEqual(['7:DELAY.ZDL', '8:LOOP.ZDL', '8:NEWFX.ZDL'])
    }
    const left = pedal(), link = await connect(left)
    left.files.push(fx)   // on the pedal, but outside the effect list
    expect(await link.installFile('NEWFX.ZDL', fx.data)).toMatchObject({ unchanged: false })
    expect(list(left)).toEqual(['7:DELAY.ZDL', '8:LOOP.ZDL', '8:NEWFX.ZDL'])
  })
  it('takes turns with the pedal page in another tab', async () => {
    let queue: Promise<unknown> = Promise.resolve()
    vi.stubGlobal('navigator', { locks: { request: (_name: string, job: () => Promise<unknown>) => { const run = queue.then(job); queue = run.catch(() => {}); return run } } })
    try {
      const fake = pedal({ latency: 1 }), fx = fakeEffect('NEWFX.ZDL', 8, 905, '1.00', 3000)
      const port = (id: string): MidiIn & { state: string } => ({ id, name: 'ZOOM MS Series', state: 'connected', onmidimessage: null })
      const a = port('a'), b = port('b'), tab = (input: MidiIn) => new ZoomLink(() => Promise.resolve<MidiAccessLike>({ inputs: new Map([['in', input]]), outputs: new Map([['out', fake.output]]), onstatechange: null }), 200)
      fake.input.onmidimessage = event => { a.onmidimessage?.(event); b.onmidimessage?.(event) }
      const tabA = tab(a), tabB = tab(b)
      await tabA.connect(); await tabB.connect()
      const results = await Promise.allSettled([tabA.installFile('NEWFX.ZDL', fx.data), new Promise(resolve => setTimeout(resolve, 40)).then(() => tabB.listFiles({ versions: true }))])
      expect(results.map(result => result.status)).toEqual(['fulfilled', 'fulfilled'])
      expect(fake.files.find(f => f.name === 'NEWFX.ZDL')?.data).toEqual(fx.data)
      expect(list(fake)).toEqual(['7:DELAY.ZDL', '8:LOOP.ZDL', '8:NEWFX.ZDL'])
    } finally { vi.unstubAllGlobals() }
  })
  it('installs IDs up to 1023, the most a patch stores', async () => {
    const fake = pedal(), link = await connect(fake)
    await link.installFile('SCR1023.ZDL', fakeEffect('SCR1023.ZDL', 8, 1023, '2.00').data)
    expect(list(fake)).toContain('8:SCR1023.ZDL')
  })
  it('replaces an installed effect only with the same effect, and leaves identical bytes alone', async () => {
    const fake = pedal(), link = await connect(fake)
    await expect(link.installFile('LOOP.ZDL', fakeEffect('LOOP.ZDL', 8, 481, '0.04').data)).rejects.toThrow(/different effect/)
    expect(await link.installFile('LOOP.ZDL', fakeEffect('LOOP.ZDL', 8, 480, '0.03').data)).toMatchObject({ unchanged: true })
    const newer = fakeEffect('LOOP.ZDL', 8, 480, '0.04', 1300)
    expect(await link.installFile('LOOP.ZDL', newer.data)).toMatchObject({ unchanged: false })
    expect(fake.files.find(f => f.name === 'LOOP.ZDL')?.data).toEqual(newer.data)
    expect(list(fake)).toEqual(['7:DELAY.ZDL', '8:LOOP.ZDL'])   // the list doesn't change
  })
  it('removes an effect: out of the list first, then the file', async () => {
    const fake = pedal(), link = await connect(fake)
    await link.removeFile('loop.zdl')
    expect(fake.files.some(f => f.name === 'LOOP.ZDL')).toBe(false)
    expect(list(fake)).toEqual(['7:DELAY.ZDL'])
    const order = fake.sent.filter(m => m[4] === 0x60 && ((m[5] === 0x20 && m[6] === 0x01) || m[5] === 0x24)).map(m => m[5] === 0x24 ? 'delete ' + String.fromCharCode(...m.slice(6, m.indexOf(0, 6))) : 'write')
    expect(order.slice(-2)).toEqual(['write', 'delete LOOP.ZDL'])
    await expect(link.removeFile('FLST_SEQ.ZDT')).rejects.toThrow(/not an effect/)
  })
  it('never removes Zoom’s own effects', async () => {
    const fake = pedal(), link = await connect(fake)
    await expect(link.removeFile('DELAY.ZDL')).rejects.toThrow(/7\/16: only added effects/)
    expect(fake.files.some(f => f.name === 'DELAY.ZDL')).toBe(true)
    expect(fake.sent.some(m => m[4] === 0x60 && (m[5] === 0x24 || (m[5] === 0x20 && m[6] === 0x01)))).toBe(false)
  })
  it('lists again after removing, and says so when the file is still there', async () => {
    const fake = pedal({ keepOnDelete: 'LOOP.ZDL' }), link = await connect(fake)
    await expect(link.removeFile('LOOP.ZDL')).rejects.toThrow(/LOOP\.ZDL is still on the pedal\. The effect list no longer names it/)
    expect(list(fake)).toEqual(['7:DELAY.ZDL'])
    expect(link.getState().status).toBe('ready')
  })
  it('writes the original effect list back when writing the new one fails', async () => {
    const fake = pedal({ failWriteOf: 'FLST_SEQ.ZDT' }), link = await connect(fake)
    const before = list(fake)
    await expect(link.installFile('NAM1SMOK.ZDL', fakeEffect('NAM1SMOK.ZDL', 8, 900, '0.26').data)).rejects.toThrow(/original effect list was written back/)
    expect(list(fake)).toEqual(before)
    expect(link.getState().status).toBe('ready')
  })
  it('writes the original effect list back when removing fails to write the new one, and hands it over for saving', async () => {
    const fake = pedal({ failWriteOf: 'FLST_SEQ.ZDT' }), link = await connect(fake), before = list(fake)
    const error = await link.removeFile('LOOP.ZDL').catch((e: Error & { previousList?: number[] }) => e)
    expect((error as Error).message).toMatch(/original effect list was written back/)
    expect(listRecords((error as { previousList: number[] }).previousList).map(r => r.name)).toEqual(['DELAY.ZDL', 'LOOP.ZDL'])
    expect(list(fake)).toEqual(before)
    expect(fake.files.some(f => f.name === 'LOOP.ZDL')).toBe(true)
    expect(link.getState().status).toBe('ready')
  })
  it('tries a failed update of an installed effect once more, then takes it out of the list and off the pedal', async () => {
    const newer = fakeEffect('LOOP.ZDL', 8, 480, '0.04', 1300)
    const once = pedal({ failWriteOf: 'LOOP.ZDL' })
    expect(await (await connect(once)).installFile('LOOP.ZDL', newer.data)).toMatchObject({ unchanged: false })
    expect(once.files.find(f => f.name === 'LOOP.ZDL')?.data).toEqual(newer.data)
    const twice = pedal({ failWriteOf: 'LOOP.ZDL', slow: { cmd: 0x23, nth: 1, ms: null } }), link = await connect(twice)   // the retry's first block goes unanswered too
    await expect(link.installFile('LOOP.ZDL', newer.data)).rejects.toThrow(/failed twice, so LOOP\.ZDL was taken out of the effect list and off the pedal\. Don’t power-cycle/)
    expect(list(twice)).toEqual(['7:DELAY.ZDL'])
    expect(twice.files.some(f => f.name === 'LOOP.ZDL')).toBe(false)
    expect(await link.installFile('LOOP.ZDL', newer.data)).toMatchObject({ unchanged: false })   // and it installs again
    expect(list(twice)).toEqual(['7:DELAY.ZDL', '8:LOOP.ZDL'])
  })
  it('writes only to the pedals and builds it was proven on', async () => {
    // An MS-50G running MIDISTOMP's MS-70CDR OS (M204) is refused: that is a firmware flip, not the MS-50G's own 3.10.
    for (const options of [{ deviceId: 0x58, firmware: 'M204' }, { deviceId: 0x58, firmware: '3.00' }, { firmware: '2.00' }, { firmware: 'D005' }, { deviceId: 0x58, firmware: 'D004' }, { deviceId: 0x7a }]) {
      const fake = pedal(options), link = await connect(fake)
      await expect(link.installFile('NAM1SMOK.ZDL', fakeEffect('NAM1SMOK.ZDL', 8, 900, '0.26').data)).rejects.toThrow(/require the MS-70CDR/)
      await expect(link.removeFile('LOOP.ZDL')).rejects.toThrow(/require the MS-70CDR/)
      expect(fake.sent.some(m => m[1] === 0x52)).toBe(false)   // no file command at all
    }
    for (const options of [{ firmware: 'M201' }, { firmware: 'D004' }, { deviceId: 0x58, firmware: '3.10' }]) {
      const base = pedal(options), link = await connect(base)
      await link.installFile('NAM1SMOK.ZDL', fakeEffect('NAM1SMOK.ZDL', 8, 900, '0.26').data)
      expect(list(base)).toContain('8:NAM1SMOK.ZDL')
      await link.removeFile('NAM1SMOK.ZDL')
      expect(list(base)).not.toContain('8:NAM1SMOK.ZDL')
    }
  })
})
