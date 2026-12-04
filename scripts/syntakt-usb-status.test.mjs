import { describe, expect, it, vi } from 'vitest'
import { linkFrame } from '../src/engine/elektron/link-wire.ts'
import { readSyntaktUsbStatus } from './syntakt-usb-status.ts'

function midiPeer(body) {
  const input = { id: 'in', name: 'Elektron Syntakt', onmidimessage: null }
  const send = vi.fn((request) => {
    const reply = linkFrame(request[6], 0x41, [0, ...body])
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
