import { describe, expect, it } from 'vitest'
import { zoomCabinetLabel, zoomEffectControls, zoomStartValues } from './zoom-effect-controls'
import { effectInfo } from './zoom-protocol'

// Synthetic effect files built here: a Zoom-style header (SIZE, INFO, optional extra chunks, then the ELF magic) and a
// knob table of 0x30-byte rows. Names and numbers are invented; nothing comes from a stock file.
type Row = { label: string; max: number; value: number; last?: boolean }
const u32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24]
const text = (s: string) => Array.from(s, c => c.charCodeAt(0))

function syntheticEffect(gid: number, id: number, rows: Row[], extra: { tag: string; body: number[] }[] = []) {
  const info = Array(0x30).fill(0)
  info.splice(0, 8, ...text('TESTFX\0\0'))
  info[0x3c - 0x1c] = gid
  info.splice(0x40 - 0x1c, 4, ...u32(id))
  info.splice(0x44 - 0x1c, 4, ...text('9.99'))
  const chunks = [...text('INFO'), ...u32(info.length), ...info, ...extra.flatMap(c => [...text(c.tag), ...u32(c.body.length), ...c.body])]
  const table = rows.flatMap(row => {
    const bytes = Array(0x30).fill(0)
    bytes.splice(0, row.label.length, ...text(row.label))
    bytes.splice(0x0c, 4, ...u32(row.max))
    bytes.splice(0x10, 4, ...u32(row.value))
    if (row.last) bytes[0x2c] = 4
    return bytes
  })
  const elf = [0x7f, ...text('ELF'), ...Array(0x40).fill(0), ...table, ...Array(0x20).fill(0)]
  return [0, 0, 0, 0, ...text('SIZE'), ...u32(8), ...u32(chunks.length), ...u32(elf.length), ...chunks, ...elf]
}

const AMP_ID = 0x04000123
const ampRows: Row[] = [
  { label: 'OnOff', max: 1, value: 0 },
  { label: 'Test Amp', max: 0xffffffff, value: 0 },
  { label: 'Gain', max: 100, value: 40 },
  { label: 'Tone', max: 100, value: 50 },
  { label: 'Level', max: 150, value: 90 },
  { label: 'Low', max: 100, value: 50 },
  { label: 'Mid', max: 100, value: 50 },
  { label: 'High', max: 100, value: 50 },
  { label: 'Air', max: 100, value: 10 },
  { label: 'CAB', max: 0, value: AMP_ID },
  { label: 'Out', max: 4, value: 2, last: true },
]
// A cabinet chunk: its id first, then names and filter data this parser doesn't read.
const cabinetChunk = (id: number) => ({ tag: 'CABI', body: [...u32(id), ...Array(0xf4).fill(0)] })

describe('zoomEffectControls', () => {
  it('finds the ELF after an amp’s extra chunk and keeps the whole 24-bit effect id on the MS-50G', () => {
    expect(effectInfo(syntheticEffect(4, AMP_ID, ampRows, [cabinetChunk(AMP_ID)]))).toEqual({ gid: 4, fxid: 0x123, version: '9.99' })
    const bass = syntheticEffect(5, 0x051000a0, ampRows, [{ tag: 'XCAB', body: Array(0xa8).fill(0) }])
    expect([effectInfo(bass, { wideId: true })?.fxid, effectInfo(bass)?.fxid]).toEqual([0x1000a0, 0xa0])
    // When the id word's top byte isn't the group, only its low 16 bits are the id, as before.
    expect(effectInfo(syntheticEffect(9, 0x013400a0, ampRows), { wideId: true })?.fxid).toBe(0xa0)
    // A header length that doesn't land on the ELF is not an effect file.
    const broken = syntheticEffect(4, AMP_ID, ampRows, [cabinetChunk(AMP_ID)])
    broken[0x0c] += 4
    expect(effectInfo(broken)).toBeUndefined()
  })

  it('reads an amp’s knobs and marks the row whose default is the file’s own cabinet id', () => {
    const controls = zoomEffectControls(syntheticEffect(4, AMP_ID, ampRows, [cabinetChunk(AMP_ID)]))!
    expect(controls.name).toBe('Test Amp')
    expect(controls.parameters.map(p => p.name)).toEqual(['Gain', 'Tone', 'Level', 'Low', 'Mid', 'High', 'Air', 'CAB', 'Out'])
    expect(controls.parameters[7]).toEqual({ name: 'CAB', max: 0, default: AMP_ID, kind: 'cabinet' })
    expect(controls.parameters[8]).toEqual({ name: 'Out', max: 4, default: 2 })
    expect(zoomStartValues(controls, 2)).toEqual([40, 50, 90, 50, 50, 50, 10, AMP_ID, 2])
    expect([zoomCabinetLabel('Test Amp', controls.parameters[7], AMP_ID), zoomCabinetLabel('Test Amp', controls.parameters[7], 0x040000f0)]).toEqual(['Test Amp', '4/240'])
  })

  it('leaves a max-0 row a plain knob without a cabinet chunk that names its default', () => {
    const plain = zoomEffectControls(syntheticEffect(4, AMP_ID, ampRows))!
    expect(plain.parameters[7]).toEqual({ name: 'CAB', max: 0, default: 0 })
    const other = zoomEffectControls(syntheticEffect(4, AMP_ID, ampRows, [cabinetChunk(0x04000999)]))!
    expect(other.parameters[7].kind).toBeUndefined()
    // A knob with max 12, like a cabinet number kept small, is an ordinary knob.
    const small = ampRows.map(row => row.label === 'CAB' ? { ...row, max: 12, value: 3 } : row)
    expect(zoomEffectControls(syntheticEffect(5, 0x051000a0, small, [{ tag: 'XCAB', body: Array(0xa8).fill(0) }]))!.parameters[7]).toEqual({ name: 'CAB', max: 12, default: 3 })
  })

  it('reads a file with only INFO before the ELF as before', () => {
    const rows: Row[] = [{ label: 'OnOff', max: 1, value: 0 }, { label: 'Echoes', max: 0xffffffff, value: 0 }, { label: 'Time', max: 2000, value: 3000 }, { label: 'Mix', max: 100, value: 30, last: true }]
    const file = syntheticEffect(6, 0x06000040, rows)
    expect(effectInfo(file)).toEqual({ gid: 6, fxid: 0x40, version: '9.99' })
    expect(zoomEffectControls(file)).toEqual({ name: 'Echoes', parameters: [{ name: 'Time', max: 2000, default: 2000 }, { name: 'Mix', max: 100, default: 30 }] })
  })
})
