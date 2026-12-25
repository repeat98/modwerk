import { describe, expect, it } from 'vitest'
import type { ControlDevice } from '../engine/elekloader/upload-usb'
import { runLifecycle } from './octatrack-usb-lifecycle'

const ascii = (text: string) => [...text].map(c => c.charCodeAt(0))
const identity = Uint8Array.from([...ascii('MWUI'), 1, 1, 0, 1, 0x10, 0x34, 0, 0x98, 0, 0, 0, 0, ...new Array<number>(32).fill(0x31),
  ...ascii('OCTATRACK'), ...new Array<number>(15).fill(0)])
/** `magic`, one module named `name` at `at`, in a reply of `bytes`. */
const list = (magic: string, bytes: number, at: number, name: string) => {
  const data = new Uint8Array(bytes)
  data.set([...ascii(magic), 1]); data.set(ascii(name), at)
  if (magic === 'MWO') data[5] = 1
  return data
}

describe('the lifecycle check on a unit with modules (#3153)', () => {
  it.each([
    ['running', 27, list('MWI', 28, 12, 'Tape Echo')],
    ['switched off', 40, list('MWO', 64, 16, 'Tape Echo')],
  ])('refuses before it sends anything while a module is %s', async (_, request, reply) => {
    const sent: number[] = []
    const unit: ControlDevice = {
      async controlTransferOut(setup) { sent.push(setup.request); throw new Error('nothing may be sent') },
      async controlTransferIn(setup) {
        const data = setup.request === 3 ? identity : setup.request === request ? reply : undefined
        return data ? { status: 'ok', data: new DataView(data.buffer) } : { status: 'stall' }
      },
    }
    await expect(runLifecycle(unit, 6, () => {})).rejects.toThrow('no modules installed, so nothing was changed. Installed: Tape Echo.')
    expect(sent).toEqual([])
  })
})
