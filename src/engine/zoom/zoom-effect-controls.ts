import { effectElfAt, effectInfo, zoomPatchParameterMax } from './zoom-protocol'

/** `default`: the value a patch starts at when this effect is put in a slot. `kind: 'cabinet'`: an amp's cabinet, whose
 * patch field holds a whole cabinet id; `default` is then that id and `max` 0 (the file's own value: the choices come
 * from every amp file on the pedal, not from this table), so the editor shows it and leaves it as it is. */
export type ZoomParameter = { name: string; max: number; default: number; kind?: 'cabinet' }
export type ZoomEffectControls = { name: string; parameters: ZoomParameter[] }

// SonicStomp descriptor layout documented by Roman Rusinov's MIT extractor.
// Read it from the connected pedal's own file, including for factory effects.
const DESCRIPTOR_SIZE = 0x30
const TABLE_START = [0x4f, 0x6e, 0x4f, 0x66, 0x66, 0] // OnOff\0
const CABINET_CHUNK = 'CABI'

export function zoomEffectControls(bytes: number[]): ZoomEffectControls | undefined {
  if (!effectInfo(bytes)) return undefined
  const data = new DataView(Uint8Array.from(bytes).buffer)
  const cabinet = cabinetId(bytes, data)
  for (let start = bytes.indexOf(TABLE_START[0], 0x50); start >= 0; start = bytes.indexOf(TABLE_START[0], start + 1)) {
    if (!TABLE_START.every((byte, index) => bytes[start + index] === byte)) continue
    const controls = readDescriptor(data, start, cabinet)
    if (controls) return controls
  }
}

/** A new effect's values for patch slot `slot`: each default, held to what the slot keeps for that knob, and an amp's
 * whole cabinet id, as the pedal itself starts a guitar amp (its group's bits over the index). */
export function zoomStartValues(controls: ZoomEffectControls | undefined, slot: number): number[] {
  return Array.from({ length: 9 }, (_, index) => {
    const parameter = controls?.parameters[index]
    return parameter?.kind === 'cabinet' ? parameter.default : Math.min(parameter?.default ?? 0, zoomPatchParameterMax(slot, index))
  })
}

/** A cabinet id as the editor shows it: the amp's own cabinet by the amp's name, another as group/index. */
export const zoomCabinetLabel = (ampName: string, parameter: ZoomParameter, value: number) =>
  value === parameter.default ? ampName : (value >>> 24) + '/' + (value & 0xffffff)

// The chunks between the SIZE chunk (ending at 0x14) and the ELF: a tag, a little-endian length, then that many bytes.
// The 16 MS-50G guitar amps add a 0xF8-byte CABI chunk after INFO: the id of the cabinet the file brings (equal to the
// amp's own effect id), its names and filter data. Its knob table then has a row with max 0 whose default is that id.
// The four bass amps' BCAB chunk is not used: their CAB row is a plain knob (max 12) a patch keeps as a small number.
function cabinetId(bytes: number[], data: DataView): number | undefined {
  const end = Math.min(effectElfAt(bytes) ?? 0, data.byteLength)
  for (let at = 0x14; at + 12 <= end; at += 8 + data.getUint32(at + 4, true)) {
    if (String.fromCharCode(...bytes.slice(at, at + 4)) === CABINET_CHUNK) return data.getUint32(at + 8, true)
  }
}

function readDescriptor(data: DataView, start: number, cabinet: number | undefined): ZoomEffectControls | undefined {
  const parameters: ZoomParameter[] = []
  let name = ''
  for (let index = 0; index < 12; index++) {
    const offset = start + index * DESCRIPTOR_SIZE
    if (offset + DESCRIPTOR_SIZE > data.byteLength) return undefined
    let label = ''
    for (let i = 0; i < 10; i++) {
      const char = data.getUint8(offset + i)
      if (!char) break
      if (char < 0x1f || char > 0x7e) return undefined
      label += char === 0x1f ? 'Hz' : String.fromCharCode(char)
    }
    const max = data.getUint32(offset + 0x0c, true), value = data.getUint32(offset + 0x10, true)
    if (index === 1) {
      if (!label || max !== 0xffffffff) return undefined
      name = label
    } else if (index > 1 && label && max === 0 && cabinet !== undefined && value === cabinet) {
      parameters.push({ name: label, max, default: value, kind: 'cabinet' })
    } else if (index > 1 && label && max !== 0xffffffff) {
      parameters.push({ name: label, max, default: Math.min(value, max) })
    }
    if (data.getUint32(offset + 0x2c, true) & 4) return name ? { name, parameters } : undefined
  }
}
