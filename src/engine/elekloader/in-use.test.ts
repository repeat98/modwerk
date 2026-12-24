import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeSession, fakeUnit } from '../../dev/octatrack-link-fake'
import { inUseBeforeSyncText, inUseFindingText, packageTarget } from './in-use'
import { removalPackage } from './module-set'
import { OctatrackLink } from './octatrack-link'
import { InUseHow, parseInUse, VendorTransportError, type InUseAnswer } from './upload-usb'

const settle = () => new Promise(resolve => setTimeout(resolve, 0))
async function linked(inUse?: ReturnType<typeof fakeUnit>['inUse']) {
  const unit = fakeUnit(), link = new OctatrackLink(unit.usb, fakeSession(unit), 300)
  unit.moduleSets = true; unit.inUse = inUse // read with the capabilities when the link opens
  link.start(); await settle(); await settle()
  return { unit, link }
}
beforeEach(() => { vi.stubGlobal('navigator', {}) })
afterEach(() => { vi.unstubAllGlobals() })

// Runtime packages as the builder makes them: an install has an image, a removal none.
const install = (id: string) => { const data = new Uint8Array(36); data.set([0x4d, 0x57, 0x52, 0x4d, 0, 4]); const view = new DataView(data.buffer); view.setUint32(8, 4); view.setUint32(28, Number.parseInt(id, 16)); return data }
const TAPE = '0000000a', FM = '0000000b', NEW = '0000000c'
const removeTape = { module: 'Tape Echo', data: removalPackage('tape-echo'), replaces: true }
const answer = (fields: Partial<InUseAnswer>): InUseAnswer => ({ module: TAPE, refusal: 7, effect: false, inParts: false, page: false, elsewhere: false, slots: 0, parts: [0, 0, 0, 0, 0, 0, 0, 0], ...fields })

describe('what a sync changes, as the unit sees it', () => {
  it('reads the module and whether the change takes it out from the package header', () => {
    expect(packageTarget(install(TAPE))).toEqual({ module: TAPE, how: InUseHow.replaced })
    const removal = removalPackage('tape-echo')
    expect(packageTarget(removal)).toEqual({ module: new DataView(removal.buffer).getUint32(28).toString(16).padStart(8, '0'), how: InUseHow.removed })
    expect(packageTarget(new Uint8Array(40))).toBeUndefined() // not a runtime package
  })
  it('refuses an IN USE reply that is not one', () => {
    const reply = new DataView(new ArrayBuffer(24)); reply.setUint32(0, 0x4d574955); reply.setUint8(4, 1); reply.setUint8(5, 1); reply.setUint8(6, 1); reply.setUint8(7, 2)
    expect(parseInUse(reply, 2, 1)).toMatchObject({ status: 'answered' })
    expect(() => parseInUse(reply, 3, 1)).toThrow(VendorTransportError) // another entry
    expect(() => parseInUse(new DataView(new ArrayBuffer(23)), 2, 1)).toThrow(VendorTransportError)
    reply.setUint8(5, 9); expect(() => parseInUse(reply, 2, 1)).toThrow(VendorTransportError)
  })
})

describe('the musician’s words', () => {
  it('names the track and slot running an effect, and what to do', () => {
    expect(inUseFindingText({ name: 'Tape Echo', how: InUseHow.removed, answer: answer({ effect: true, slots: 1 << 10 }) }))
      .toBe('Track 3 runs Tape Echo as its FX2 effect, and this sync removes it. Pick another effect for FX2 on Track 3, then sync again.')
    expect(inUseFindingText({ name: 'Tape Echo', how: InUseHow.replaced, answer: answer({ effect: true, slots: 1 << 0 | 1 << 13 }) }))
      .toBe('Tape Echo runs as FX1 on Track 1 and FX2 on Track 6 in the current Part, and this sync updates it. Pick other effects there, then sync again.')
  })
  it('names the Part, its saved copy and the track holding a machine, and says to save the Part', () => {
    const parts = [0, 0, 0, 0, 0, 1 << 1, 0, 0] // saved copy of Part 2, Track 2
    expect(inUseFindingText({ name: 'FM Synth', how: InUseHow.removed, answer: answer({ inParts: true, parts }) }))
      .toBe('FM Synth is still the machine on Track 2 in Part 2 (its saved copy) of this bank, and this sync removes it. Give that track another machine and save Part 2, then sync again.')
    expect(inUseFindingText({ name: 'FM Synth', how: InUseHow.removed, answer: answer({ inParts: true, parts: [1, 0, 0, 1 << 7, 0, 0, 0, 0] }) }))
      .toMatch(/^FM Synth is still the machine on Track 1 in Part 1 and Track 8 in Part 4 of this bank.*save those Parts, then sync again\.$/)
  })
  it('says to close an open page, and to stop using what it cannot place', () => {
    expect(inUseFindingText({ name: 'Tuner', how: InUseHow.replaced, answer: answer({ refusal: 11, page: true }) })).toBe('A page or window of Tuner is still open on the Octatrack, and this sync updates it. Close it, then sync again.')
    expect(inUseFindingText({ name: 'Output Matrix', how: InUseHow.removed, answer: answer({ elsewhere: true }) })).toMatch(/^The Octatrack is still using Output Matrix, and this sync removes it\./)
    expect(inUseBeforeSyncText([{ name: 'Tuner', how: InUseHow.replaced, answer: answer({ refusal: 11, page: true }) }])).toMatch(/Close it, then sync again\. Nothing was sent\.$/)
  })
})

describe('a sync asks the unit first', () => {
  const sync = (link: OctatrackLink) => link.installModules('Live', [{ ...removeTape, data: removalPackageOf(TAPE) }, { module: 'New', data: install(NEW), replaces: false }])
  const removalPackageOf = (id: string) => { const data = removalPackage('x'); new DataView(data.buffer).setUint32(28, Number.parseInt(id, 16)); return data }

  it('asks nothing of a base without the capability and sends as before', async () => {
    const { unit, link } = await linked(); unit.modules = [TAPE]
    await sync(link)
    expect(unit.inUseAsked).toBeUndefined()
    expect(link.getState().notice?.tone).toBe('success')
  })
  it('stops before sending when a track runs an effect the sync removes, naming the track and slot', async () => {
    const unit = fakeUnit(), connect = vi.fn(fakeSession(unit)), link = new OctatrackLink(unit.usb, connect, 300)
    unit.moduleSets = true; unit.modules = [FM, TAPE]
    unit.inUse = { [TAPE]: { refusal: 7, held: 1, slots: 1 << 10 } }
    link.start(); await settle(); await settle()
    const opened = connect.mock.calls.length
    await sync(link)
    expect(connect).toHaveBeenCalledTimes(opened) // no upload session was opened: nothing was sent
    expect(unit.inUseAsked).toEqual([1 | 1 << 8, 1 | 1 << 8]) // its INVENTORY entry, removed; PENDING once, then the answer
    expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'error', text: 'Track 3 runs Tape Echo as its FX2 effect, and this sync removes it. Pick another effect for FX2 on Track 3, then sync again. Nothing was sent.' } })
    expect(unit.kept).toEqual([])
  })
  it('names a machine an inactive Part keeps in its saved copy', async () => {
    const { unit, link } = await linked({ [FM]: { refusal: 7, held: 2, parts: [0, 0, 0, 0, 0, 1 << 4, 0, 0] } }); unit.modules = [FM]
    await link.installModules('Live', [{ module: 'FM Synth', data: removalPackageOf(FM), replaces: true }])
    expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'error', text: expect.stringMatching(/^FM Synth is still the machine on Track 5 in Part 2 \(its saved copy\) of this bank, and this sync removes it\. Give that track another machine and save Part 2/) } })
  })
  it('asks about an update as a replacement and sends when nothing holds it', async () => {
    const { unit, link } = await linked({}); unit.modules = [TAPE]
    await link.installModules('Live', [{ module: 'Tape Echo', data: install(TAPE), replaces: true }])
    expect(unit.inUseAsked).toEqual([2 << 8, 2 << 8])
    expect(link.getState().notice?.tone).toBe('success')
  })
  it('sends as before when the read fails, the base is busy, or the module is not running', async () => {
    for (const fails of ['transfer', 'busy'] as const) {
      const { unit, link } = await linked({ [TAPE]: { refusal: 7, held: 1, slots: 1 } }); unit.modules = [TAPE]; unit.inUseFails = fails
      await sync(link)
      expect(link.getState().notice?.tone).toBe('success')
    }
    const { unit, link } = await linked({ [FM]: { refusal: 7, held: 1, slots: 1 } }); unit.modules = [FM] // Tape Echo is not on the unit: nothing to ask
    await sync(link)
    expect(unit.inUseAsked).toBeUndefined()
    expect(link.getState().notice?.tone).toBe('success')
  })
  it('answers whereInUse outside a sync', async () => {
    const { unit, link } = await linked({ [TAPE]: { refusal: 11, held: 4 } }); unit.modules = [TAPE]
    const found = await link.whereInUse([{ module: 'Tape Echo', data: install(TAPE), replaces: true }])
    expect(found).toEqual([expect.objectContaining({ name: 'Tape Echo', how: InUseHow.replaced, answer: expect.objectContaining({ page: true, refusal: 11 }) })])
    expect(await link.whereInUse([{ module: 'New', data: install(NEW) }])).toEqual([])
  })
})

describe('a leftover IN USE answer', () => {
  it('is never taken for the answer to a new question', async () => {
    const { UsbVendorTransport } = await import('./upload-usb')
    const reply = (status: number) => { const view = new DataView(new ArrayBuffer(24)); view.setUint32(0, 0x4d574955); view.setUint8(4, 1); view.setUint8(5, status); view.setUint8(6, 2); view.setUint8(7, 3); return view }
    // The base answers a question nobody read (ANSWERED), then treats the read as new (PENDING), then answers it.
    const statuses = [1, 0, 1], seen: number[] = []
    const transport = new UsbVendorTransport({
      async controlTransferOut() { throw new Error('IN USE must be read-only') },
      async controlTransferIn() { const status = statuses.shift() ?? 1; seen.push(status); return { status: 'ok', data: reply(status) } },
    }, 6)
    expect(await transport.inUse(3, 2, undefined, { pollMs: 0 })).toBeTruthy()
    expect(seen).toEqual([1, 0, 1])
  })
})
