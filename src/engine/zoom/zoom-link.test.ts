import { describe, expect, it, vi } from 'vitest'
import { fakeCurrentPatch, fakeEffect, fakeEffectList, fakeZoomPedal, withFakeEffectControls } from '../../dev/zoom-pedal-fake'
import { ZoomLink } from './zoom-link'
import { MIDISTOMP_FEATURES, canEditPatches, canFlashBase, canReadPatches, canWriteFiles, programChange, zoomBaseOn, crc32, editCurrentPatch, liveSlots, effectInfo, pack7, parseCurrentPatch, parseIdentity, parseLoad, unpack7 } from './zoom-protocol'

const connected = async (pedal: ReturnType<typeof fakeZoomPedal>, timeout = 200) => {
  const link = new ZoomLink(() => Promise.resolve(pedal.access), timeout)
  await link.connect()
  return link
}

describe('the Zoom file protocol', () => {
  it('packs 8-bit data into 7-bit MIDI bytes and back', () => {
    const data = Array.from({ length: 300 }, (_, i) => (i * 37 + 11) & 0xff)
    const packed = pack7(data)
    expect(packed.every(b => b < 0x80)).toBe(true)
    expect(unpack7(packed).slice(0, data.length)).toEqual(data)
  })
  it('uses the standard CRC-32', () => expect(crc32(Array.from('123456789', c => c.charCodeAt(0)))).toBe(0xcbf43926))
  it('reads model and firmware from the identity reply', () => {
    expect(parseIdentity([0xf0, 0x7e, 0, 0x06, 0x02, 0x52, 0x61, 0, 0, 0, 0x32, 0x2e, 0x31, 0x30, 0xf7])).toEqual({ deviceId: 0x61, model: 'MS-70CDR', firmware: '2.10' })
    expect(parseIdentity([0xf0, 0x7e, 0, 0x06, 0x02, 0x41, 0x61, 0xf7])).toBeUndefined()
  })
  it('reads MIDISTOMP’s load reply as its diag.c sends it', () => {
    // MIDISTOMP's 06 code compiled for the host by its tests/test_diag_sysex.py harness (per 25742 cycles, window 133).
    const m = 'F0 7D 4D 53 54 47 11 44 0E 64 00 00 7D 3F 00 20 00 55 4A 00 00 6D 00 11 00 00 0D 02 00 00 03 00 19 00 00 00 00 00 00 00 00 00 00 00 00 00 00 20 00 62 0E 00 00 00 00 01 00 00 02 00 00 00 05 08 00 00 00 5A 00 00 00 04 70 11 01 00 42 01 00 00 00 00 00 00 00 58 02 00 00 00 54 61 70 65 45 00 63 68 6F 2D 00 00 00 00 00 00 00 00 2D 00 00 00 00 00 00 00 00 2D 00 00 00 00 00 00 00 00 4E 00 41 4D 31 00 00 00 00 00 3F 00 00 00 00 00 00 00 00 F7'
    expect(parseLoad(m.split(' ').map(h => parseInt(h, 16)))).toEqual({ window: 133, cpu: 473, audio: 301, audioMax: 352, perform: 12, midi: 4, system: 2, late: 2, lateTotal: 70000, dsp: 1050,
      slots: [{ name: 'TapeEcho', cpu: 120, dsp: 450 }, { name: '-', cpu: 0, dsp: 0 }, { name: '-', cpu: 0, dsp: 0 }, { name: '-', cpu: 0, dsp: 0 }, { name: 'NAM1', cpu: 70, dsp: 600 }, { name: '?', cpu: 0, dsp: 0 }] })
  })
  it('reads an effect file header', () => expect(effectInfo(fakeEffect('LOOP.ZDL', 8, 480, '0.03').data)).toEqual({ gid: 8, fxid: 480, version: '0.03' }))
  it('changes only the requested parameter bits and preserves the unverified bit in slot 5', () => {
    const patch = fakeCurrentPatch('Overlay', [{ index: 4, gid: 9, fxid: 16, values: [100, 0, 0, 0, 0, 0, 0, 0, 128] }])
    const raw = unpack7(patch.slice(5, -1))
    raw[7] = 0xed
    const initial = [...patch.slice(0, 5), ...pack7(raw), 0xf7]
    const result = editCurrentPatch(initial, [{ slot: 4, parameter: 8, value: 26 }])
    const want = raw.slice()
    want[4 * 18 + 16] = 128 + 26
    expect(unpack7(result.slice(5, -1))).toEqual(want)
    expect(parseCurrentPatch(result)?.slots[0].values[8]).toBe(154)
    expect(() => editCurrentPatch(initial, [{ slot: 4, parameter: 8, value: 128 }])).toThrow('does not fit')
  })
  it('renames a patch, puts an effect in an empty slot with its knobs, and empties one', () => {
    const patch = fakeCurrentPatch('Before', [{ index: 0, gid: 7, fxid: 16, values: [250, 35] }, { index: 1, gid: 8, fxid: 993, values: [1] }])
    const edited = editCurrentPatch(patch, [{ slot: 1, gid: 0, fxid: 0, values: [] }, { name: 'Afterglow ✓ long' }, { slot: 3, parameter: 1, value: 9 }, { slot: 3, gid: 9, fxid: 40, values: [5, 6, 7] }])
    expect(parseCurrentPatch(edited)).toEqual({ name: 'Afterglow', slots: [
      { index: 0, gid: 7, fxid: 16, enabled: true, values: [250, 35, 0, 0, 0, 0, 0, 0, 0] },
      { index: 3, gid: 9, fxid: 40, enabled: true, values: [5, 9, 7, 0, 0, 0, 0, 0, 0] },
    ] })
    // The slot count grew to cover slot 4; the bytes nobody has mapped stay as they were.
    expect(unpack7(edited.slice(5, -1))[109] >> 2 & 7).toBe(4)
    expect(() => editCurrentPatch(patch, [{ slot: 6, gid: 9, fxid: 40, values: [] }])).toThrow('no such slot')
    expect(() => editCurrentPatch(patch, [{ slot: 2, parameter: 0, value: 1 }])).toThrow('no longer in the active patch')
  })
  it('knows where knobs move live and where patches may be changed', () => {
    expect([liveSlots('2.10'), liveSlots('M201'), liveSlots('M204'), liveSlots('M310'), liveSlots(undefined)]).toEqual([3, 3, 6, 6, 3])
    const on = (firmware: string, deviceId = 0x61) => canEditPatches({ deviceId, model: 'MS-70CDR', firmware })
    expect([on('2.10'), on('M201'), on('D004'), on('M204'), on('2.00'), on('D005'), on('M204', 0x58)]).toEqual([true, true, true, true, false, false, false])
    // The MS-50G: its own 3.10, Zoom's or the base (G204), never the MS-70CDR's OS on it (M204), another Zoom version,
    // nor the MS-70CDR's 2.10 rule.
    expect([on('3.10', 0x58), on('G204', 0x58), on('3.00', 0x58), on('2.10', 0x58), on('3.10', 0x5f), on('G204')]).toEqual([true, true, false, false, false, false])
    const pedal = (firmware: string, deviceId = 0x58) => ({ deviceId, model: 'MS-50G', firmware })
    expect([canReadPatches(pedal('G204')), canWriteFiles(pedal('G204')), canWriteFiles(pedal('M204')), canWriteFiles(pedal('G204', 0x61))]).toEqual([true, true, false, false])
    // G2xx numbers programs as MIDISTOMP does (PROG CH START NO.), but has the stock three live slots.
    expect([programChange(0, 'G204'), programChange(0, '3.10')]).toEqual([[0xc0, 1], [0xc0, 0]])
    expect(liveSlots('G204')).toBe(3)
  })
  it('knows each pedal’s base by its tag, and flashes a base only on its own pedal', () => {
    const pedal = (firmware: string, deviceId: number) => ({ deviceId, model: '', firmware })
    expect([zoomBaseOn(pedal('M201', 0x61)), zoomBaseOn(pedal('G204', 0x58)), zoomBaseOn(pedal('M201', 0x58)), zoomBaseOn(pedal('G204', 0x61)), zoomBaseOn(pedal('3.10', 0x58))])
      .toEqual(['zoom-ms-70cdr', 'zoom-ms-50g', undefined, undefined, undefined])
    expect([canFlashBase(pedal('1.10', 0x58), 'zoom-ms-50g'), canFlashBase(pedal('1.10', 0x58), 'zoom-ms-70cdr'), canFlashBase(pedal('1.10', 0x61), 'zoom-ms-50g'), canFlashBase(pedal('3.10', 0x58), 'zoom-ms-50g'), canFlashBase(pedal('1.10', 0x5f))])
      .toEqual([true, false, false, false, false])
  })
})

describe('the Zoom link', () => {
  it('reads a file again when a block fails its checksum, and stops after three tries', async () => {
    const files = [fakeEffect('ONE.ZDL', 8, 480, '1.00'), fakeEffect('TWO.ZDL', 8, 481, '1.00')]
    const once = await connected(fakeZoomPedal({ files, badReadBlocks: 1 }))
    expect((await once.backup()).files).toBe(2)
    expect(once.getState().notice?.tone).not.toBe('error')
    const always = await connected(fakeZoomPedal({ files, badReadBlocks: 3 }))
    await expect(always.backup()).rejects.toThrow(/ONE\.ZDL: a block failed its checksum 3 times/)
  })
  it('identifies the pedal', async () => {
    const link = await connected(fakeZoomPedal())
    expect(link.getState()).toMatchObject({ status: 'ready', identity: { model: 'MS-70CDR', firmware: '2.10' } })
  })
  it('says so when no Zoom pedal is plugged in, or it stays silent', async () => {
    const other = await connected(fakeZoomPedal({ portName: 'IAC Driver Bus 1' }))
    expect(other.getState()).toMatchObject({ status: 'idle', notice: { tone: 'error' } })
    const silent = await connected(fakeZoomPedal({ silent: true }), 30)
    expect(silent.getState().notice?.text).toMatch(/didn’t answer/)
  })
  it('reads all six slots as a typed patch without entering editor mode', async () => {
    const slots = Array.from({ length: 6 }, (_, index) => ({
      index, gid: 8, fxid: 1018 - 27 * index, enabled: index % 2 === 0,
      values: [4095 - index, 2047 - index, 2047 - index, 255, 194, 129, 128, 511 - index, 130 + index],
    }))
    const pedal = fakeZoomPedal({ patch: fakeCurrentPatch('Live Six', slots) }), link = await connected(pedal)
    expect(await link.currentPatch()).toEqual({ name: 'Live Six', slots })
    expect(pedal.sent.filter(m => m[1] === 0x52)).toEqual([[0xf0, 0x52, 0, 0x61, 0x29, 0xf7]])
  })

  it('leaves other models, the MS-50G off Zoom’s 3.10, and update mode alone and reports a missing patch reply', async () => {
    const others = [{ deviceId: 0x58, firmware: 'M204' }, { deviceId: 0x58, firmware: '3.00' }, { deviceId: 0x58, firmware: '1.10' }, { deviceId: 0x5f, firmware: '3.10' }, { firmware: '1.10' }]
    for (const pedal of others.map(options => fakeZoomPedal({ ...options, patch: fakeCurrentPatch('Hidden', [], options.deviceId) }))) {
      const link = await connected(pedal, 30)
      await expect(link.currentPatch()).rejects.toThrow('normal mode')
      expect(pedal.sent.some(m => m[1] === 0x52)).toBe(false)
    }
    const link = await connected(fakeZoomPedal({ patch: fakeCurrentPatch('Short', []).slice(0, -2) }), 30)
    await expect(link.currentPatch()).rejects.toThrow('did not return its active patch')
  })

  it('reads, changes and saves the patch of an MS-50G on Zoom’s 3.10, asking it by its own device id', async () => {
    const fifty = Array.from({ length: 50 }, (_, at) => fakeCurrentPatch('Patch ' + (at + 1), [{ index: 0, gid: 4, fxid: 16, values: [at] }], 0x58))
    const pedal = fakeZoomPedal({ deviceId: 0x58, firmware: '3.10', patches: fifty, program: 4 }), link = await connected(pedal)
    expect(link.getState().identity).toMatchObject({ deviceId: 0x58, model: 'MS-50G', firmware: '3.10' })
    const shown = await link.currentPatch()
    expect(shown).toEqual({ name: 'Patch 5', slots: [{ index: 0, gid: 4, fxid: 16, enabled: true, values: [4, 0, 0, 0, 0, 0, 0, 0, 0] }] })
    const applied = await link.applyPatchChanges(shown, [{ slot: 0, parameter: 0, value: 77 }, { name: 'Fifty G' }])
    expect(applied).toEqual({ name: 'Fifty G', slots: [{ index: 0, gid: 4, fxid: 16, enabled: true, values: [77, 0, 0, 0, 0, 0, 0, 0, 0] }] })
    expect((await link.savePatch(9, applied)).name).toBe('Fifty G')
    expect(parseCurrentPatch(pedal.patches![9])?.slots[0].values[0]).toBe(77)
    expect(parseCurrentPatch(pedal.patches![4])?.name).toBe('Patch 5')
    // Every Zoom SysEx went to the MS-50G's id; the edit buffer it was sent carries that id too.
    const zoom = pedal.sent.filter(m => m[1] === 0x52)
    expect(zoom.length).toBeGreaterThan(0)
    expect(zoom.every(m => m[3] === 0x58)).toBe(true)
    expect(zoom.some(m => m[4] === 0x28 && m.length === 146)).toBe(true)
    expect(pedal.sent.filter(m => m[1] === 0x52 && m[4] === 0x32).map(m => m[8])).toEqual([9])
    await expect(link.openPatch(50)).rejects.toThrow('The MS-50G has patches 1 to 50.')
  })

  it('sends no patch writes for an unsupported firmware or if a patch changed since reading', async () => {
    for (const firmware of ['D004', 'D005']) {
      const patch = fakeCurrentPatch('Original', [{ index: 0, gid: 8, fxid: 240, values: [100] }])
      const pedal = fakeZoomPedal({ patch, firmware }), link = await connected(pedal)
      const expected = await link.currentPatch()
      patch.splice(0, patch.length, ...fakeCurrentPatch('New patch', [{ index: 0, gid: 8, fxid: 240 }]))
      await expect(link.applyPatchChanges(expected, [{ slot: 0, parameter: 0, value: 50 }]))
        .rejects.toThrow(firmware === 'D004' ? 'patch changed' : 'require the MS-70CDR')
      expect(pedal.sent.some(message => message[1] === 0x52 && [0x50, 0x28, 0x32].includes(message[4]))).toBe(false)
    }
  })

  describe('beyond the edit buffer', () => {
    const fifty = () => Array.from({ length: 50 }, (_, at) => fakeCurrentPatch('Patch ' + (at + 1), [{ index: 0, gid: 7, fxid: 16, values: [at] }]))
    const edited = fakeCurrentPatch('Edited', [{ index: 0, gid: 7, fxid: 16, values: [999] }])

    it('reads all fifty, then goes back to the patch a program change said and keeps its changes', async () => {
      const pedal = fakeZoomPedal({ patches: fifty() }), link = await connected(pedal)
      pedal.turn(5)
      await vi.waitFor(() => expect(link.getState().program).toBe(5))
      pedal.patch!.splice(0, 146, ...edited)
      const seen: number[] = []
      const { patches, program } = await link.readPatches(at => seen.push(at))
      expect(seen).toEqual(Array.from({ length: 50 }, (_, at) => at))
      expect(patches.map(p => p?.name)).toEqual(Array.from({ length: 50 }, (_, at) => 'Patch ' + (at + 1)))
      expect(program).toBe(5)
      expect([pedal.program, link.getState().program, parseCurrentPatch(pedal.patch!)?.name]).toEqual([5, 5, 'Edited'])
      expect(pedal.sent.some(m => m[4] === 0x32)).toBe(false)
    })
    it('keeps an edited buffer when no program change said where it was, and forgets the program', async () => {
      const pedal = fakeZoomPedal({ patches: fifty(), program: 3 }), link = await connected(pedal)
      pedal.patch!.splice(0, 146, ...edited)
      const { program } = await link.readPatches()
      expect(program).toBeUndefined()
      expect(link.getState().program).toBeUndefined()
      expect(parseCurrentPatch(pedal.patch!)?.name).toBe('Edited')
      expect(pedal.patches![49]).toEqual(fifty()[49])
    })
    it('finds the patch by its contents when nothing was edited', async () => {
      const pedal = fakeZoomPedal({ patches: fifty(), program: 7 }), link = await connected(pedal)
      expect((await link.readPatches()).program).toBe(7)
      expect(pedal.program).toBe(7)
    })
    it('opens a patch, and saves the edit buffer into another one, reading it back', async () => {
      const pedal = fakeZoomPedal({ patches: fifty() }), link = await connected(pedal)
      expect((await link.openPatch(12)).name).toBe('Patch 13')
      expect(link.getState().program).toBe(12)
      pedal.patch!.splice(0, 146, ...edited)
      expect((await link.savePatch(30)).name).toBe('Edited')
      expect(pedal.patches![30]).toEqual(edited)
      expect(pedal.patches![12]).toEqual(fifty()[12])
      expect([pedal.program, link.getState().program]).toEqual([30, 30])
      await expect(link.openPatch(50)).rejects.toThrow('patches 1 to 50')
    })
    it('saves nothing on a firmware where patches aren’t changed', async () => {
      const pedal = fakeZoomPedal({ patches: fifty(), firmware: 'D005' }), link = await connected(pedal)
      await expect(link.savePatch(2)).rejects.toThrow('Patch changes require')
      expect(link.liveKnob(0, 0, 5)).toBe(false)
      expect(pedal.sent.some(m => m[0] === 0xc0 || [0x31, 0x32, 0x50].includes(m[4]))).toBe(false)
    })
    it('reads no patches, and writes none back, on a firmware where patches aren’t changed', async () => {
      const pedal = fakeZoomPedal({ patches: fifty(), firmware: 'D005' }), link = await connected(pedal)
      pedal.patch!.splice(0, 146, ...edited)
      const before = pedal.sent.length
      await expect(link.readPatches()).rejects.toThrow('Patch changes require')
      // Only patch traffic counts: the link's MIDISTOMP hello after connecting (7D) waits on the shared lock behind
      // earlier links' hellos, so it may go out inside this window or before it.
      expect(pedal.sent.slice(before).filter(m => m[1] !== 0x7d)).toEqual([])
      expect(parseCurrentPatch(pedal.patch!)?.name).toBe('Edited')
    })
    it('saves nothing when the pedal plays another patch than the one the page shows', async () => {
      const pedal = fakeZoomPedal({ patches: fifty() }), link = await connected(pedal)
      const shown = await link.openPatch(12)
      pedal.patch!.splice(0, 146, ...fifty()[20])   // chosen on the pedal: no program change comes
      await expect(link.savePatch(12, shown)).rejects.toThrow('nothing was saved')
      expect(pedal.patches![12]).toEqual(fifty()[12])
      expect(pedal.sent.some(m => m[4] === 0x32)).toBe(false)
      expect((await link.savePatch(12, parseCurrentPatch(fifty()[20])!)).name).toBe('Patch 21')
    })
    it('numbers programs as the firmware does: PC 0 opens patch 1 on Zoom’s, PC 1 on MIDISTOMP', async () => {
      for (const [firmware, numbers] of [['2.10', [0, 12, 49]], ['M204', [1, 13, 50]]] as const) {
        const pedal = fakeZoomPedal({ patches: fifty(), firmware }), link = await connected(pedal)
        expect([(await link.openPatch(0)).name, (await link.openPatch(12)).name, (await link.openPatch(49)).name]).toEqual(['Patch 1', 'Patch 13', 'Patch 50'])
        expect(pedal.sent.filter(m => m[0] === 0xc0).map(m => m[1])).toEqual(numbers)
      }
      // Read all on MIDISTOMP: each patch in its own row, patch 1 included.
      const pedal = fakeZoomPedal({ patches: fifty(), firmware: 'M204' }), link = await connected(pedal)
      expect((await link.readPatches()).patches.map(p => p?.name)).toEqual(fifty().map((_, at) => 'Patch ' + (at + 1)))
      // Save stores into the patch it was given and reads that one back.
      await link.openPatch(20)
      expect((await link.savePatch(20, parseCurrentPatch(fifty()[20])!)).name).toBe('Patch 21')
      expect(pedal.sent.filter(m => m[4] === 0x32).map(m => m[8])).toEqual([20])
    })
    it('turns knobs live in the first three slots on Zoom’s firmware, in all six from MIDISTOMP 2.0.4', async () => {
      const zoom = fakeZoomPedal({ patches: fifty() }), link = await connected(zoom)
      expect([link.liveKnob(0, 0, 300), link.liveKnob(2, 8, 5), link.liveKnob(3, 0, 1)]).toEqual([true, true, false])
      await vi.waitFor(() => expect(zoom.knobs).toEqual([[0, 2, 44, 2, 0xf7], [2, 10, 5, 0, 0xf7]]))
      expect(zoom.sent.filter(m => m[4] === 0x50)).toHaveLength(1)
      const midistomp = await connected(fakeZoomPedal({ patches: fifty(), firmware: 'M204' }))
      expect(midistomp.liveKnob(5, 0, 1)).toBe(true)
    })
  })

  describe('finding a patch’s effects', () => {
    // 32 effects in group 6, listed in effect-ID order as on an MS-70CDR.
    const names = Array.from({ length: 32 }, (_, i) => 'E' + String(i).padStart(2, '0') + '.ZDL')
    const effects = (order = names) => [...names.map((name, i) => withFakeEffectControls(fakeEffect(name, 6, 8 * (i + 1), '1.00'), 'Fx' + i, [['Rate', 100]])), fakeEffectList({ 6: order })]
    const patch = (fxid: number) => ({ name: 'P', slots: [{ index: 0, gid: 6, fxid, enabled: true, values: [] }] })
    const opens = (pedal: ReturnType<typeof fakeZoomPedal>) => pedal.sent.filter(m => m[1] === 0x52 && m[4] === 0x60 && m[5] === 0x20).length

    it('searches the group in ID order instead of reading every header', async () => {
      const pedal = fakeZoomPedal({ files: effects() }), link = await connected(pedal), files = await link.listFiles()
      const before = opens(pedal), found = await link.patchEffects(patch(8 * 21), files)
      expect(found.get('6/168')).toMatchObject({ file: { name: 'E20.ZDL' }, controls: { name: 'Fx20', parameters: [{ name: 'Rate', max: 100 }] } })
      // The effect list, at most log2(32) + 2 headers (the match's neighbours), and the knob table: not 32 headers.
      expect(opens(pedal) - before).toBeLessThanOrEqual(1 + 7 + 1)
    })
    it('reads every header in the group when the list is out of ID order', async () => {
      const pedal = fakeZoomPedal({ files: effects([...names].reverse()) }), link = await connected(pedal), files = await link.listFiles()
      expect((await link.patchEffects(patch(8 * 21), files)).get('6/168')?.file.name).toBe('E20.ZDL')
    })
    it('shows how many headers it reads out of ID order, and keeps each one as it comes', async () => {
      // As on an MS-50G, whose list is alphabetical: the first lookup reads the group header by header.
      const kept = new Map<string, string>(), storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v) }, removeItem: (k: string) => { kept.delete(k) } }
      const pedal = fakeZoomPedal({ files: effects([...names].reverse()) })
      const link = new ZoomLink(() => Promise.resolve(pedal.access), 200, 1000, storage)
      await link.connect()
      const files = await link.listFiles(), labels: string[] = [], writes: number[] = []
      const stop = link.subscribe(() => { const { progress } = link.getState(); if (progress?.label === 'Finding the patch’s effects') labels.push(progress.done + '/' + progress.total) })
      const setItem = storage.setItem
      storage.setItem = (k, v) => { writes.push(JSON.parse(v).heads.length); setItem(k, v) }
      await link.patchEffects(patch(8 * 21), files)
      stop()
      expect(labels.at(-1)).toBe('32/32')
      // Kept header by header, not once at the end.
      expect(writes.filter(n => n > 0).length).toBeGreaterThan(10)
    })
    it('still refuses to guess between two files with the same ID', async () => {
      const files = effects(), twin = withFakeEffectControls(fakeEffect('E20B.ZDL', 6, 168, '2.00'), 'Twin', [['Rate', 100]])
      const pedal = fakeZoomPedal({ files: [...files.slice(0, 21), twin, ...files.slice(21, -1), fakeEffectList({ 6: [...names.slice(0, 21), 'E20B.ZDL', ...names.slice(21)] })] })
      const link = await connected(pedal), found = await link.patchEffects(patch(168), await link.listFiles())
      expect(found.has('6/168')).toBe(true)
      expect(found.get('6/168')).toBeUndefined()
    })
    it('keeps headers and knob tables for the next connection, until forgotten', async () => {
      const kept = new Map<string, string>(), storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v) }, removeItem: (k: string) => { kept.delete(k) } }
      const pedal = fakeZoomPedal({ files: effects() })
      const first = new ZoomLink(() => Promise.resolve(pedal.access), 200, 1000, storage)
      await first.connect()
      const files = await first.listFiles()
      await first.patchEffects(patch(8 * 21), files)
      const second = new ZoomLink(() => Promise.resolve(pedal.access), 200, 1000, storage)
      await second.connect()
      const before = opens(pedal), found = await second.patchEffects(patch(8 * 21), files)
      expect(found.get('6/168')).toMatchObject({ file: { name: 'E20.ZDL' }, controls: { name: 'Fx20' } })
      expect(opens(pedal) - before).toBe(1)   // the effect list only
      second.forgetEffects()
      expect(kept.size).toBe(0)
      const again = opens(pedal)
      await second.patchEffects(patch(8 * 21), files)
      expect(opens(pedal) - again).toBeGreaterThan(2)
    })
    it('finds a twin another tool added at the end of the group, not next to the match', async () => {
      // Zoom's IDs in order in group 8, then what was added: the twin of E20's ID, then an added effect after it.
      const zoom = names.map((name, i) => withFakeEffectControls(fakeEffect(name, 8, 8 * (i + 1), '1.00'), 'Fx' + i, [['Rate', 100]]))
      const twin = withFakeEffectControls(fakeEffect('TWIN.ZDL', 8, 168, '2.00'), 'Twin', [['Rate', 100]])
      const added = withFakeEffectControls(fakeEffect('ADDED.ZDL', 8, 600, '1.00'), 'Added', [['Rate', 100]])
      const pedal = fakeZoomPedal({ files: [...zoom, twin, added, fakeEffectList({ 8: [...names, 'TWIN.ZDL', 'ADDED.ZDL'] })] })
      const link = await connected(pedal), files = await link.listFiles()
      const found = await link.patchEffects({ name: 'P', slots: [{ index: 0, gid: 8, fxid: 168, enabled: true, values: [] }] }, files)
      expect(found.has('8/168')).toBe(true)
      expect(found.get('8/168')).toBeUndefined()
    })
    it('drops the kept headers when another tool changed the effect list', async () => {
      const kept = new Map<string, string>(), storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v) }, removeItem: (k: string) => { kept.delete(k) } }
      const pedal = fakeZoomPedal({ files: [...effects(), fakeEffect('NEW.ZDL', 6, 999, '1.00')] })
      const first = new ZoomLink(() => Promise.resolve(pedal.access), 200, 1000, storage)
      await first.connect()
      const files = await first.listFiles()
      await first.patchEffects(patch(8 * 21), files)
      const at = pedal.files.findIndex(f => f.name === 'FLST_SEQ.ZDT')
      pedal.files[at] = fakeEffectList({ 6: [...names, 'NEW.ZDL'] })
      const second = new ZoomLink(() => Promise.resolve(pedal.access), 200, 1000, storage)
      await second.connect()
      const before = opens(pedal)
      expect((await second.patchEffects(patch(8 * 21), files)).get('6/168')?.file.name).toBe('E20.ZDL')
      // The effect list and the search's headers again (at least log2(33)), not just the list and a neighbour or two.
      expect(opens(pedal) - before).toBeGreaterThanOrEqual(1 + 5)
    })
    it('keeps no header read from another pedal under this pedal’s effect list', async () => {
      // A, then B (LOOP.ZDL at the same name and size, another ID, another list) seen only by the Pedal page's
      // listFiles, then A again: A's Editor reads LOOP.ZDL from the pedal, not B's header.
      const kept = new Map<string, string>(), storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v) }, removeItem: (k: string) => { kept.delete(k) } }
      const a = fakeZoomPedal({ files: [fakeEffect('LOOP.ZDL', 8, 480, '0.03'), fakeEffectList({ 8: ['LOOP.ZDL'] })] })
      const b = fakeZoomPedal({ files: [fakeEffect('LOOP.ZDL', 8, 481, '0.03'), fakeEffect('X.ZDL', 8, 500, '1.00'), fakeEffectList({ 8: ['LOOP.ZDL', 'X.ZDL'] })] })
      const link = (pedal: typeof a) => new ZoomLink(() => Promise.resolve(pedal.access), 200, 1000, storage)
      const first = link(a); await first.connect()
      await first.patchEffects({ name: 'P', slots: [{ index: 0, gid: 8, fxid: 480, enabled: true, values: [] }] }, await first.listFiles())
      const second = link(b); await second.connect()
      expect((await second.listFiles({ versions: true })).find(f => f.name === 'LOOP.ZDL')?.effect?.fxid).toBe(481)
      const again = link(a); await again.connect()
      const found = await again.patchEffects({ name: 'P', slots: [{ index: 0, gid: 8, fxid: 480, enabled: true, values: [] }] }, await again.listFiles())
      expect(found.get('8/480')?.file.name).toBe('LOOP.ZDL')
    })
    it('keeps no header under an effect list it wrote before checking the kept copy', async () => {
      // A's headers are kept. B (LOOP.ZDL at the same name and size, another ID) installs an effect before any
      // keepFor: the kept copy must stay A's, not be relabelled with B's new list, or B's Editor trusts A's header.
      const kept = new Map<string, string>(), storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v) }, removeItem: (k: string) => { kept.delete(k) } }
      const a = fakeZoomPedal({ files: [fakeEffect('LOOP.ZDL', 8, 480, '0.03'), fakeEffectList({ 8: ['LOOP.ZDL'] })] })
      const b = fakeZoomPedal({ files: [fakeEffect('LOOP.ZDL', 8, 481, '0.03'), fakeEffect('X.ZDL', 8, 500, '1.00'), fakeEffectList({ 8: ['LOOP.ZDL', 'X.ZDL'] })] })
      const link = (pedal: typeof a) => new ZoomLink(() => Promise.resolve(pedal.access), 200, 1000, storage)
      const first = link(a); await first.connect()
      await first.patchEffects({ name: 'P', slots: [{ index: 0, gid: 8, fxid: 480, enabled: true, values: [] }] }, await first.listFiles())
      const second = link(b); await second.connect()
      await second.installFile('NEW.ZDL', fakeEffect('NEW.ZDL', 8, 901, '1.00').data)
      const again = link(b); await again.connect()
      const found = await again.patchEffects({ name: 'P', slots: [{ index: 0, gid: 8, fxid: 481, enabled: true, values: [] }] }, await again.listFiles())
      expect(found.get('8/481')?.file.name).toBe('LOOP.ZDL')
    })
    it('checks an install’s ID against the pedal’s headers, never the ones kept in the browser', async () => {
      // Two MS-70CDRs in one browser: LOOP.ZDL has the same name and size on both, but another ID on the second.
      const kept = new Map<string, string>(), storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v) }, removeItem: (k: string) => { kept.delete(k) } }
      const on = (fxid: number) => fakeZoomPedal({ files: [fakeEffect('LOOP.ZDL', 8, fxid, '0.03'), fakeEffectList({ 8: ['LOOP.ZDL'] })] })
      const a = on(480), b = on(481)
      const first = new ZoomLink(() => Promise.resolve(a.access), 200, 1000, storage)
      await first.connect()
      await first.effectChoices()
      expect((await first.listFiles({ versions: true })).find(f => f.name === 'LOOP.ZDL')?.effect?.fxid).toBe(480)
      expect(kept.size).toBe(1)
      const second = new ZoomLink(() => Promise.resolve(b.access), 200, 1000, storage)
      await second.connect()
      const { moved } = await second.installFile('GOOEY.ZDL', fakeEffect('GOOEY.ZDL', 8, 481, '1.00').data)
      expect(moved).toMatchObject({ from: 481, clash: 'LOOP.ZDL' })
      expect(effectInfo(b.files.find(f => f.name === 'GOOEY.ZDL')!.data)?.fxid).not.toBe(481)
    })
  })

  it('lists files with each effect’s id and version, and the free space', async () => {
    const files = [fakeEffect('LOOP.ZDL', 8, 480, '0.03'), fakeEffect('DELAY.ZDL', 7, 16, '1.00'), { name: 'FLST_SEQ.ZDT', data: Array(4108).fill(0) }]
    const link = await connected(fakeZoomPedal({ files, free: 123_456 }))
    const listed = await link.listFiles({ versions: true })
    expect(listed.map(f => [f.name, f.size, f.effect?.fxid])).toEqual([['LOOP.ZDL', 1200, 480], ['DELAY.ZDL', 1200, 16], ['FLST_SEQ.ZDT', 4108, undefined]])
    expect(await link.freeSpace()).toBe(123_456)
    expect(link.getState().status).toBe('ready')
  })
  it('reads the headers of effects the effect list puts in group 8 or doesn’t name, not the others', async () => {
    const files = [fakeEffect('LOOP.ZDL', 8, 480, '0.03'), fakeEffect('DELAY.ZDL', 7, 16, '1.00'), fakeEffect('HAND.ZDL', 8, 500, '0.01'), fakeEffectList({ 7: ['DELAY.ZDL'], 8: ['LOOP.ZDL'] })]
    const link = await connected(fakeZoomPedal({ files }))
    expect((await link.listFiles({ versions: true })).map(f => [f.name, f.effect?.fxid])).toEqual([['LOOP.ZDL', 480], ['DELAY.ZDL', undefined], ['HAND.ZDL', 500], ['FLST_SEQ.ZDT', undefined]])
  })
  it('backs up every file whole, and sends nothing that writes', async () => {
    const files = [fakeEffect('LOOP.ZDL', 8, 480, '0.03', 3000), { name: 'FLST_SEQ.ZDT', data: Array.from({ length: 4108 }, (_, i) => i & 0xff) }]
    const pedal = fakeZoomPedal({ files }), link = await connected(pedal)
    const { files: count, zip } = await link.backup()
    expect(count).toBe(2)
    const bytes = new Uint8Array(await zip.arrayBuffer())
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 3, 4])
    expect(zip.size).toBeGreaterThan(3000 + 4108)
    // Writes (0x23), deletes (0x24) and opening for writing (0x20 0x01) never go out.
    const fileCommands = pedal.sent.filter(m => m[1] === 0x52 && m[4] === 0x60)
    expect(fileCommands.some(m => m[5] === 0x23 || m[5] === 0x24 || (m[5] === 0x20 && m[6] === 0x01))).toBe(false)
  })
  it('runs one file operation at a time', async () => {
    const link = await connected(fakeZoomPedal({ files: [fakeEffect('A.ZDL', 8, 500, '0.26')] }))
    const [a, b] = await Promise.all([link.listFiles(), link.freeSpace()])
    expect(a).toHaveLength(1); expect(b).toBe(400_000)
  })
  it('asks for a connection before reading', async () => {
    const link = new ZoomLink(() => Promise.resolve(fakeZoomPedal().access))
    await expect(link.listFiles()).rejects.toThrow(/Connect/)
  })
  it('saves nothing when a reply is lost, and the next operation works', async () => {
    const files = ['A', 'B', 'C', 'D', 'E'].map((n, i) => fakeEffect(n + '.ZDL', 8, 500 + i, '0.26'))
    const link = await connected(fakeZoomPedal({ files, slow: { cmd: 0x26, nth: 2, ms: null } }), 60)
    await expect(link.backup()).rejects.toThrow(/stopped answering/)
    expect(link.getState().status).toBe('ready')
    expect((await link.listFiles()).map(f => f.name)).toEqual(['A.ZDL', 'B.ZDL', 'C.ZDL', 'D.ZDL', 'E.ZDL'])
  })
  it('never takes a late reply as the answer to the next request', async () => {
    const files = ['A', 'B', 'C'].map((n, i) => fakeEffect(n + '.ZDL', 8, 500 + i, '0.26'))
    const link = await connected(fakeZoomPedal({ files, latency: 20, slow: { cmd: 0x26, nth: 1, ms: 70 } }), 60)
    await expect(link.listFiles()).rejects.toThrow(/stopped answering/)   // the reply comes after the timeout…
    expect((await link.listFiles()).map(f => f.name)).toEqual(['A.ZDL', 'B.ZDL', 'C.ZDL'])   // …and is swallowed, not read as the next answer
  })
})

describe('MIDISTOMP over USB', () => {
  const load = { cpu: 473, audio: 301, audioMax: 352, perform: 12, midi: 4, system: 2, late: 0, lateTotal: 3, dsp: 1350,
    slots: [{ name: 'TapeEcho', cpu: 120, dsp: 450 }, { name: 'Looper', cpu: 80, dsp: 300 }, { name: '-', cpu: 0, dsp: 0 }, { name: '-', cpu: 0, dsp: 0 }, { name: 'NAM1', cpu: 70, dsp: 600 }, { name: '?', cpu: 0, dsp: 0 }] }
  const hello = (pedal: ReturnType<typeof fakeZoomPedal>, link: ZoomLink) => vi.waitFor(() => expect(pedal.sent.some(m => m[1] === 0x7d)).toBe(true)).then(() => new Promise(resolve => setTimeout(resolve, 60))).then(() => link.getState().identity)

  it('reads the base’s version and features from its hello', async () => {
    const pedal = fakeZoomPedal({ firmware: 'M201', midistomp: { version: [2, 0, 2], features: 0b111_1111_1111 } }), link = await connected(pedal)
    expect((await hello(pedal, link))?.midistomp).toEqual({ version: '2.0.2', features: MIDISTOMP_FEATURES })
  })
  it('asks a stock pedal too, which never answers, and then reads no load', async () => {
    const pedal = fakeZoomPedal(), link = await connected(pedal, 50)
    expect((await hello(pedal, link))?.midistomp).toBeUndefined()
    expect(await link.load()).toBeUndefined()
    expect(pedal.sent.filter(m => m[1] === 0x7d)).toEqual([[0xf0, 0x7d, 0x4d, 0x53, 0x54, 0x01, 1, 0xf7]])
  })
  it('identifies an MS-50G on Zoom’s 3.10, reads its files and backs them up', async () => {
    const files = [fakeEffect('DELAY.ZDL', 8, 8, '1.00', 3000), fakeEffectList({ 8: ['DELAY.ZDL'] })]
    const pedal = fakeZoomPedal({ deviceId: 0x58, firmware: '3.10', files }), link = await connected(pedal)
    expect(link.getState()).toMatchObject({ status: 'ready', identity: { deviceId: 0x58, model: 'MS-50G', firmware: '3.10' } })
    expect((await link.listFiles({ versions: true })).map(f => [f.name, f.size])).toEqual([['DELAY.ZDL', 3000], ['FLST_SEQ.ZDT', 4108]])
    expect((await link.backup()).files).toBe(2)
    expect(pedal.sent.filter(m => m[1] === 0x52).every(m => m[3] === 0x58)).toBe(true)   // every request addressed to the MS-50G
  })
  it('sends nothing of its own to a pedal in update mode, an MS-70CDR or an MS-50G', async () => {
    for (const deviceId of [0x61, 0x58]) {
      const pedal = fakeZoomPedal({ deviceId, firmware: '1.10' })
      await connected(pedal)
      await new Promise(resolve => setTimeout(resolve, 60))
      expect(pedal.sent.some(m => m[1] === 0x7d)).toBe(false)
    }
  })
  it('reads the SYSTEM screen’s load, each answer a new window', async () => {
    const pedal = fakeZoomPedal({ firmware: 'M201', midistomp: { version: [2, 0, 2], features: 1, load } }), link = await connected(pedal)
    await hello(pedal, link)
    const first = await link.load(), second = await link.load()
    expect(first).toEqual({ window: 1, ...load })
    expect(second?.window).toBe(2)
  })
  it('says null when the base answers the hello but not the load', async () => {
    const pedal = fakeZoomPedal({ firmware: 'M201', midistomp: { version: [2, 0, 1], features: 1 } }), link = await connected(pedal, 50)
    await hello(pedal, link)
    expect(await link.load()).toBeNull()
  })
  it('reads the load in turn with a file operation, without showing as one', async () => {
    const files = [fakeEffect('A.ZDL', 8, 480, '0.01'), fakeEffect('B.ZDL', 8, 481, '0.01')]
    const pedal = fakeZoomPedal({ files, firmware: 'M201', midistomp: { version: [2, 0, 2], features: 1, load } }), link = await connected(pedal)
    await hello(pedal, link)
    const statuses: string[] = [], stop = link.subscribe(() => statuses.push(link.getState().status))
    const [listed, reading] = await Promise.all([link.listFiles(), link.load()])
    stop()
    expect(listed.map(f => f.name)).toEqual(['A.ZDL', 'B.ZDL'])
    expect(reading?.cpu).toBe(473)
    expect(statuses.at(-1)).toBe('ready')
  })
})
