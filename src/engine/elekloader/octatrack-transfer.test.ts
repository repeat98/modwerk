import { afterEach, expect, it, vi } from 'vitest'
import { fakeSession, fakeUnit } from '../../dev/octatrack-link-fake'
import { OctatrackLink } from './octatrack-link'
import { UploadUnconfirmedError } from './upload-session'
import { UsbVendorTransport, type ControlDevice } from './upload-usb'
import { encodeUploadRequest, ZERO_DIGEST } from './upload-wire'

const binding = { session: '11'.repeat(32), transaction: 1 }
const chunk = encodeUploadRequest({ ...binding, command: 'chunk', offset: 1024, data: new Uint8Array(256).fill(11) })
const begin = encodeUploadRequest({ ...binding, command: 'begin', length: 2048, generation: 1, base: ZERO_DIGEST, digest: '22'.repeat(32) })
const commit = encodeUploadRequest({ ...binding, command: 'commit' })

// The browser returned an OUT result with a short byte count. Only the matching REFUSED allows another attempt.
function shortTransfer(status = 3, sequence = 1, repeat = false) {
  const sent: { sequence: number; bytes: Uint8Array }[] = []
  const device: ControlDevice = {
    async controlTransferOut(setup, data) {
      sent.push({ sequence: setup.value, bytes: data.slice() })
      return { status: 'ok', bytesWritten: sent.length === 1 || repeat ? data.length - 16 : data.length }
    },
    async controlTransferIn() {
      const current = sent.length === 1 || repeat
      const code = !sent.length ? 0 : current ? status : 2
      const seq = !sent.length ? 0 : current && !repeat ? sequence : sent.length
      const data = new Uint8Array(code === 2 ? 152 : 8)
      data.set([0x4d, 0x57, 0x55, 0x54, 1, code, 0, seq])
      return { status: 'ok', data: new DataView(data.buffer) }
    },
  }
  const transfer = (bytes: Uint8Array) => new UsbVendorTransport(device, 6, { retries: 2 }).exchange(bytes, new AbortController().signal)
  return { sent, transfer }
}

it.each([['begin', begin], ['chunk', chunk]] as const)('resends only a confirmed short %s with a new sequence', async (_, bytes) => {
  const { sent, transfer } = shortTransfer()
  await transfer(bytes)
  expect(sent).toEqual([{ sequence: 1, bytes }, { sequence: 2, bytes }])
})

it('never resends a stale or unknown result, a successful command, or a publication', async () => {
  for (const [status, sequence, bytes] of [[3, 0, chunk], [0, 1, chunk], [3, 1, commit], [2, 1, chunk]] as const) {
    const { sent, transfer } = shortTransfer(status, sequence)
    if (status === 2) await transfer(bytes)
    else await expect(transfer(bytes)).rejects.toThrow()
    expect(sent).toHaveLength(1)
  }
})

it('limits consecutive short writes to the configured retry count', async () => {
  const { sent, transfer } = shortTransfer(3, 1, true)
  await expect(transfer(chunk)).rejects.toMatchObject({ notExecuted: true })
  expect(sent).toHaveLength(3)
})

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })
it.each(['enter', 'begin'] as const)('explains an early USB failure after recovery without replaying %s', async command => {
  vi.stubGlobal('navigator', {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const unit = fakeUnit(), connect = fakeSession(unit)
  const stage = vi.fn()
  let dropped = false
  const link = new OctatrackLink(unit.usb, async (...args) => {
    const session = await connect(...args)
    if (dropped) return session
    return Object.create(session, { connectionTrusted: { get: () => !dropped }, stage: { value: stage.mockImplementation(async () => {
      dropped = true
      throw new UploadUnconfirmedError('fixture', session.status, new DOMException('fixture', 'NetworkError'), { command })
    }) } })
  }, 300)
  await link.connect()
  await link.installModules('Fixture', [{ module: 'Fixture', data: new Uint8Array(512) }])
  expect(stage).toHaveBeenCalledOnce()
  expect(link.getState().notice?.text).toContain('before any module data')
  expect(link.getState().notice?.text).toContain('USB cable')
  expect(link.getState().notice?.card).toBeUndefined()
})

it('offers a different USB port and the card after a second interrupted data transfer', async () => {
  vi.stubGlobal('navigator', {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const unit = fakeUnit()
  unit.stallAbove = 100
  const link = new OctatrackLink(unit.usb, fakeSession(unit), 300)
  await link.connect()
  const changes = [{ module: 'Fixture', data: new Uint8Array(10000) }]
  await link.installModules('Fixture', changes)
  expect(link.getState().notice?.card).toBeUndefined()
  await link.installModules('Fixture', changes)
  const notice = link.getState().notice
  expect(notice?.card).toBe(true)
  expect(notice?.text).toContain('different cable or USB port')
  expect(notice?.text).toContain('load this set from the card')
  expect(notice?.text).not.toContain('before any module data')
})
