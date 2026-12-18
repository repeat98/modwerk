import { describe, expect, it, vi } from 'vitest'
import { get32, linkFrame, pack7, u32 } from '../src/engine/elektron/link-wire.ts'
import { readSyntaktDiag, readSyntaktLoad, readSyntaktLog } from '../src/engine/elektron/syntakt-link.ts'
import { readSyntaktUsbStatus } from './machine-syntakt-usb-status.ts'

function midiPeer(body) {
  const input = { id: 'in', name: 'Elektron Syntakt', onmidimessage: null }
  const send = vi.fn((request) => {
    const payload = typeof body === 'function' ? body(request) : [0, ...body]
    const reply = linkFrame(request[6], request[7] | 0x40, payload)
    input.onmidimessage?.({ data: reply.slice(0, 7) })
    input.onmidimessage?.({ data: reply.slice(7) })
  })
  const output = { id: 'out', name: input.name, send }
  const close = vi.fn()
  const open = async () => ({ inputs: new Map([['in', input]]), outputs: new Map([['out', output]]), onstatechange: null, close })
  return { input, open, send, close }
}

describe('the Syntakt developer USB status adapter', () => {
  it('requests a Modwerk identity and gives the MIDI port back', async () => {
    const peer = midiPeer([0x16, 1, 42, 77, 87, 85, 49])
    await expect(readSyntaktUsbStatus('modwerk', peer.open)).resolves.toEqual({ machine: 'syntakt', base: 'Modwerk', build: 'MWU1', stock: '1.42' })
    expect(peer.send).toHaveBeenCalledTimes(1)
    const request = peer.send.mock.calls[0][0]
    expect(request).toEqual(Array.from(linkFrame(request[6], 0x01)))
    expect(peer.input.onmidimessage).toBeNull()
    expect(peer.close).toHaveBeenCalledTimes(1)
  })
  it('closes the MIDI access when the identity is invalid', async () => {
    const peer = midiPeer([0x16])
    await expect(readSyntaktUsbStatus('modwerk', peer.open)).rejects.toThrow('invalid identity')
    expect(peer.close).toHaveBeenCalledTimes(1)
  })
})

describe('Syntakt USB diagnostics', () => {
  it('reads the MWDG v2 log in bounded blocks through the existing parser', async () => {
    const log = new Uint8Array(6148), view = new DataView(log.buffer)
    view.setUint32(0, 0x4d574447)
    view.setUint32(4, 2)
    view.setUint32(8, 0x12345678)
    view.setUint32(12, 1)
    view.setUint32(16, 2)
    const first = 132 + 96 * 32
    view.setUint32(first, 1)
    view.setUint16(first + 16, 1)
    view.setUint32(first + 92, 2)
    view.setUint32(first + 92 + 12, 0x4d574431)
    view.setUint16(first + 92 + 16, 7)
    const peer = midiPeer(request => {
      if (request[7] === 0x22) return [0, ...u32(0x46001000), ...u32(log.length)]
      expect(request[7]).toBe(0x24)
      const offset = get32(request, 8), count = get32(request, 13)
      expect(count).toBe(Math.min(128, log.length - offset))
      return [0, ...u32(offset), ...u32(count), ...pack7(log.subarray(offset, offset + count))]
    })
    await expect(readSyntaktDiag(await peer.open())).resolves.toEqual({ address: 0x46001000, size: 6148 })
    const result = await readSyntaktLog(await peer.open())
    expect(result).toMatchObject({ version: 2, nonce: 0x12345678, boot: 1, loads: [] })
    expect(result.incidents.map(({ kind, a }) => [kind, a])).toEqual([['start', 0], ['base', 0x4d574431]])
    expect(peer.send).toHaveBeenCalledTimes(51)
    expect(peer.input.onmidimessage).toBeNull()
  })

  it('distinguishes unavailable audio load from a measured zero', async () => {
    const peer = midiPeer(request => { expect(request[7]).toBe(0x23); return [2] })
    await expect(readSyntaktLoad(await peer.open())).resolves.toBe('unsupported')
  })

  it('closes the MIDI line if the unit sends a truncated log block', async () => {
    const peer = midiPeer(request => request[7] === 0x22 ? [0, ...u32(0x46001000), ...u32(6148)] : [0, ...u32(0), ...u32(128)])
    await expect(readSyntaktLog(await peer.open())).rejects.toThrow('invalid log block')
    expect(peer.input.onmidimessage).toBeNull()
  })
})
