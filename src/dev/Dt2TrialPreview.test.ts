// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeUploadRequest, ZERO_DIGEST } from '../engine/elekloader/upload-wire'
import { LINK_COMMANDS, linkRequest, unpack7 } from '../engine/elektron/dn2-link'
import type { TrialCapabilities } from '../engine/elektron/elektron-trial-client'
import Dt2TrialPreview from './Dt2TrialPreview'
import { createMockDt2Client, createMockDt2Device } from './dt2-trial-mock'

vi.mock('../engine/elektron/usb-upgrade', async original => ({
  ...await original<typeof import('../engine/elektron/usb-upgrade')>(),
  browserMidi: () => { throw new Error('The mock Status page must not initialize browser MIDI') },
}))

let container: HTMLElement
let root: Root
const statusPage = () => container.querySelector('section[aria-label="Status"]')!
const text = () => container.textContent
const button = (name: string) => [...statusPage().querySelectorAll('button')].find(item => item.textContent === name)!
const click = (name: string) => act(() => button(name).click())
const settle = () => act(() => vi.runAllTimersAsync())
const modules = () => [...statusPage().querySelectorAll('.hub-unit-modules strong')].map(item => item.textContent)

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function open(actions?: TrialCapabilities) {
  const device = createMockDt2Device(undefined, actions)
  const readPart = device.inventory
  const checkLink = vi.spyOn(device, 'checkLink')
  const hello = vi.spyOn(device, 'hello')
  const inventory = vi.spyOn(device, 'inventory')
  const undo = vi.spyOn(device, 'undo')
  const tryInRam = vi.spyOn(device, 'tryInRam')
  const sent: Uint8Array[] = []
  const openLine = device.reconnect
  const openReconnectLine = vi.spyOn(device, 'reconnect').mockImplementation(() => {
    const line = openLine()
    const send = line.send
    line.send = frame => { sent.push(frame); send(frame) }
    return line
  })
  const mock = createMockDt2Client(device)
  const reconnect = vi.spyOn(mock.client, 'reconnect')
  await act(() => root.render(createElement(Dt2TrialPreview, { makeMock: () => mock })))
  expect(container.querySelector('nav[aria-label="Your Digitakt II"] a[aria-current="page"]')?.getAttribute('href')).toBe('#digitakt-ii/unit')
  expect(statusPage().closest('.hub-pane')).not.toBeNull()
  expect(text()).toContain('Reading the box')
  expect(button('Try').disabled).toBe(true)
  await settle()
  return { device, checkLink, hello, inventory, undo, tryInRam, reconnect, openReconnectLine, readPart, sent }
}

function expectReconnectReads(sent: Uint8Array[], reads: readonly ('ident' | 'hello')[]) {
  expect(sent).toHaveLength(reads.length)
  for (const [index, command] of reads.entries()) {
    const frame = sent[index]
    if (command === 'ident') expect(frame).toEqual(linkRequest(frame[6], 'ident'))
    else {
      expect(frame[7]).toBe(LINK_COMMANDS.upload)
      expect(unpack7(frame.subarray(8, -1))).toEqual(encodeUploadRequest({ command: 'hello' }))
    }
  }
}

async function setScenario(value: string) {
  const picker = statusPage().querySelector('select')!
  await act(() => {
    picker.value = value
    picker.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

describe('Digitakt II beta Status page', () => {
  it('reads the box, tries in RAM and verifies that Undo restores the prior set', async () => {
    const { checkLink, hello, inventory } = await open()
    expect(text()).toContain('DT2-MOCK-01')
    expect(text()).toContain('1.17')
    expect(text()).toContain('7f31c2a0')
    expect(modules()).toEqual(['Track Names'])
    expect(button('Keep').disabled).toBe(true)
    expect(button('Undo').disabled).toBe(true)

    await click('Try')
    expect(text()).toContain('Starting trial')
    expect(modules()).toEqual(['Track Names'])
    await settle()
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])
    expect(text()).toContain('Trial in RAM')
    expect(text()).toContain('Undo restores the previous set: Track Names')
    expect(button('Keep').disabled).toBe(true)

    await click('Undo')
    expect(button('Undo').disabled).toBe(true)
    expect(text()).toContain('Undoing trial')
    await settle()
    expect(checkLink).toHaveBeenCalledTimes(3)
    expect(hello).toHaveBeenCalledTimes(6)
    expect(inventory.mock.calls.flat()).toEqual([0, 16, 0, 16, 32, 48, 0, 16])
    expect(modules()).toEqual(['Track Names'])
    expect(text()).toContain('Previous set restored')
    expect(button('Try').disabled).toBe(false)
  })

  it.each([
    ['drop-before-restore', ['Track Names', 'Chord Arp'], 'Box checked.', false],
    ['drop-after-restore', ['Track Names'], 'Previous set restored', true],
  ] as const)('reads actual mock state after %s without replaying Undo', async (scenario, expected, message, undoDisabled) => {
    const { checkLink, hello, inventory, undo, tryInRam, reconnect, sent } = await open()
    await click('Try')
    await settle()
    await setScenario(scenario)
    await click('Undo')
    await settle()
    expect(hello).toHaveBeenCalledTimes(4)
    expect(text()).toContain('USB disconnected')
    expect(text()).toContain('Last confirmed set')
    expect(text()).toContain('Undo result unknown')
    expect(text()).toContain('Last read base')
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])
    expect(button('Undo')).toBeUndefined()
    expect(button('Keep').disabled).toBe(true)

    checkLink.mockClear()
    hello.mockClear()
    inventory.mockClear()
    await click('Reconnect')
    expect(button('Reconnect').disabled).toBe(true)
    expect(text()).toContain('Undo result unknown')
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])
    await settle()
    expect(checkLink).toHaveBeenCalledOnce()
    expect(hello).toHaveBeenCalledTimes(2)
    expect(checkLink.mock.invocationCallOrder[0]).toBeLessThan(hello.mock.invocationCallOrder[0])
    expect(hello.mock.invocationCallOrder[0]).toBeLessThan(inventory.mock.invocationCallOrder[0])
    expect(inventory.mock.invocationCallOrder.at(-1)).toBeLessThan(hello.mock.invocationCallOrder[1])
    expect(inventory.mock.calls.flat()).toEqual(undoDisabled ? [0, 16] : [0, 16, 32, 48])
    expect(tryInRam).toHaveBeenCalledOnce()
    expect(undo).toHaveBeenCalledOnce()
    expectReconnectReads(sent, ['ident', 'hello', 'hello'])
    expect(reconnect).toHaveBeenCalledOnce()
    await expect(reconnect.mock.results[0].value).resolves.toMatchObject({
      build: { machine: 'digitakt-ii', os: '1.17', digest: '7f31c2a0'.repeat(8) },
      session: { continuity: 'same-session' },
      capabilities: { try: true, keep: false, undo: true },
      status: 'confirmed',
      activeSet: { phase: undoDisabled ? 'normal' : 'trial', modules: expected.map(name => expect.objectContaining({ name })) },
    })
    expect(text()).toContain('On the box')
    expect(text()).toContain('Reconnected to the same session.')
    expect(text()).toContain(message)
    expect(text()).not.toContain('Undo result unknown')
    expect(modules()).toEqual(expected)
    expect(button('Undo').disabled).toBe(undoDisabled)
    expect(button('Keep').disabled).toBe(true)
  })

  it.each([
    ['missing', 'drop-no-reply'],
    ['truncated', 'drop-after-restore'],
  ] as const)('stops at a %s IDENT reply and lets Reconnect try again', async (failure, scenario) => {
    const { hello, inventory, undo, tryInRam, openReconnectLine, sent } = await open()
    await click('Try')
    await settle()
    await setScenario(scenario)
    await click('Undo')
    await settle()

    if (failure === 'truncated') {
      const openLine = openReconnectLine.getMockImplementation()!
      openReconnectLine.mockImplementationOnce(() => {
        const line = openLine()
        const next = line.next
        line.next = async ms => {
          const reply = await next(ms)
          // Keep the matching SysEx header and success status, but omit the IDENT counters.
          return reply?.[7] === (LINK_COMMANDS.ident | 0x40) ? Uint8Array.of(...reply.subarray(0, 9), 0xf7) : reply
        }
        return line
      })
    }
    hello.mockClear()
    inventory.mockClear()
    await click('Reconnect')
    await settle()
    expectReconnectReads(sent, ['ident'])
    expect(hello).not.toHaveBeenCalled()
    expect(inventory).not.toHaveBeenCalled()
    expect(text()).toContain('Device state unconfirmed')
    expect(text()).toContain('Reconnect reply unconfirmed.')
    expect(text()).toContain('Undo result unknown')
    expect(text()).toContain('Last confirmed set')
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])
    expect(button('Reconnect').disabled).toBe(false)
    expect(button('Keep').disabled).toBe(true)

    await click('Reconnect')
    await settle()
    expectReconnectReads(sent, ['ident', 'ident', 'hello', 'hello'])
    expect(tryInRam).toHaveBeenCalledOnce()
    expect(undo).toHaveBeenCalledOnce()
    expect(text()).toContain('Previous set restored')
    expect(text()).toContain('On the box')
    expect(modules()).toEqual(['Track Names'])
    expect(button('Keep').disabled).toBe(true)
  })

  it('replaces the last confirmed set when reconnect confirms an empty inventory', async () => {
    const { hello, inventory, tryInRam } = await open()
    const initial = await hello.mock.results.at(-1)!.value
    tryInRam.mockRejectedValueOnce(new Error('Mock USB disconnected'))
    await click('Try')
    await settle()
    expect(text()).toContain('Last confirmed set')
    expect(modules()).toEqual(['Track Names'])

    const empty = { ...initial, generation: initial.generation + 1, active: '0a'.repeat(32) }
    hello.mockClear().mockResolvedValueOnce(empty).mockResolvedValueOnce(empty)
    inventory.mockClear().mockResolvedValueOnce({ offset: 0, data: Uint8Array.of(0x4d, 0x57, 0x49, 0) })

    await click('Reconnect')
    await settle()
    expect(hello).toHaveBeenCalledTimes(2)
    expect(inventory.mock.calls).toEqual([[0]])
    expect(hello.mock.invocationCallOrder[0]).toBeLessThan(inventory.mock.invocationCallOrder[0])
    expect(inventory.mock.invocationCallOrder[0]).toBeLessThan(hello.mock.invocationCallOrder[1])
    expect(text()).toContain('On the box')
    expect(text()).toContain('No modules running.')
    expect(text()).not.toContain('Track Names')
    expect(text()).not.toContain('Last confirmed set')
  })

  it('keeps the last confirmed list until HELLO and INVENTORY agree', async () => {
    const { device, hello, inventory, reconnect, readPart } = await open()
    const normal = await hello.mock.results.at(-1)!.value
    await click('Try')
    await settle()
    await setScenario('drop-after-restore')
    await click('Undo')
    await settle()

    const lastHello = await hello.mock.results.at(-1)!.value
    hello.mockResolvedValueOnce({ ...lastHello, phase: 'recovery', activeKnown: false, active: null })
    inventory.mockClear()
    await click('Reconnect')
    await settle()
    expect(inventory).not.toHaveBeenCalled()
    expect(text()).toContain('Reconnected to the same session.')
    expect(text()).toContain('Last confirmed set')
    expect(text()).toContain('Undo result unknown')
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])

    // Change the generation after INVENTORY starts, with a valid record still available.
    let generation = normal.generation
    const reportSet = async () => ({ ...normal, generation })
    hello.mockImplementationOnce(reportSet).mockImplementationOnce(reportSet)
    inventory.mockImplementationOnce(async offset => {
      const part = await readPart(offset)
      generation++
      return part
    })
    await click('Reconnect')
    await settle()
    await expect(reconnect.mock.results.at(-1)!.value).resolves.toMatchObject({
      status: 'unconfirmed', reason: 'set-changed-during-read',
    })
    expect(text()).toContain('Reconnected to the same session.')
    expect(text()).toContain('Undo result unknown')
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])

    hello.mockResolvedValueOnce(normal).mockResolvedValueOnce({ ...normal, session: '99'.repeat(32) })
    await click('Reconnect')
    await settle()
    await expect(reconnect.mock.results.at(-1)!.value).resolves.toMatchObject({
      status: 'unconfirmed', reason: 'session-changed-during-read',
    })
    expect(text()).toContain('Reconnect reply unconfirmed.')
    expect(text()).toContain('Undo result unknown')
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])

    inventory.mockImplementationOnce(async () => ({ offset: 16, data: new Uint8Array([0x4d, 0x57, 0x49, 1]) }))
    await click('Reconnect')
    await settle()
    expect(text()).toContain('Undo result unknown')
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])

    // Reconnect must render the device's name even when the host build record has a different one.
    const reading = device.inventory(0)
    await settle()
    const first = await reading
    first.data[12] = 0x74
    inventory.mockResolvedValueOnce(first)
    await click('Reconnect')
    await settle()
    expect(text()).toContain('Previous set restored')
    expect(modules()).toEqual(['track Names'])
  })

  it.each([
    [{ session: '99'.repeat(32) }, 'new-session', 'New session detected.'],
    [{ active: '99'.repeat(32) }, 'same-session', 'Reconnected to the same session.'],
  ] as const)('uses HELLO to qualify the Undo result with %j', async (field, continuity, message) => {
    const { hello, reconnect } = await open()
    const normal = await hello.mock.results.at(-1)!.value
    await click('Try')
    await settle()
    await setScenario('drop-after-restore')
    await click('Undo')
    await settle()
    const returned = { ...normal, ...field }
    hello.mockResolvedValueOnce(returned).mockResolvedValueOnce(returned)
    await click('Reconnect')
    await settle()
    await expect(reconnect.mock.results[0].value).resolves.toMatchObject({
      status: 'confirmed', session: { continuity },
    })
    expect(text()).toContain('Box checked')
    expect(text()).toContain(message)
    expect(text()).not.toContain('Previous set restored')
    expect(modules()).toEqual(['Track Names'])
  })

  it.each([
    ['drop-new-session', 'New session detected.', 'Box checked', 1],
    ['drop-after-restore', 'Reconnect reply unconfirmed.', 'Previous set restored', 0],
  ] as const)('keeps Undo pending when reconnect cannot confirm inventory after %s', async (scenario, message, final, inventoryReads) => {
    const { hello, inventory, undo, tryInRam, sent } = await open()
    await click('Try')
    await settle()
    await setScenario(scenario)
    await click('Undo')
    await settle()

    if (scenario === 'drop-new-session') inventory.mockRejectedValueOnce(new Error('Inventory temporarily unavailable'))
    if (scenario === 'drop-after-restore') {
      const lastHello = await hello.mock.results.at(-1)!.value
      hello.mockResolvedValueOnce({ ...lastHello, session: ZERO_DIGEST })
    }
    inventory.mockClear()
    await click('Reconnect')
    await settle()
    expectReconnectReads(sent, ['ident', 'hello'])
    expect(inventory).toHaveBeenCalledTimes(inventoryReads)
    expect(text()).toContain(message)
    expect(text()).toContain('Undo result unknown')
    expect(text()).toContain('Last confirmed set')
    expect(text()).not.toContain('Previous set restored')
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])
    expect(button('Keep').disabled).toBe(true)

    await click('Reconnect')
    await settle()
    expectReconnectReads(sent, ['ident', 'hello', 'ident', 'hello', 'hello'])
    expect(tryInRam).toHaveBeenCalledOnce()
    expect(undo).toHaveBeenCalledOnce()
    expect(text()).toContain(final)
    expect(text()).toContain('On the box')
    expect(text()).not.toContain('Undo result unknown')
    expect(modules()).toEqual(['Track Names'])
  })

  it('disables actions the connected build does not support', async () => {
    const { device, undo } = await open({ try: false, undo: false, keep: true })
    expect(text()).toContain('Try unavailable')
    expect(button('Try').disabled).toBe(true)
    expect(button('Keep').disabled).toBe(true)

    // Simulate a trial started elsewhere before opening the panel.
    const writing = device.tryInRam()
    await settle()
    await writing
    await act(() => root.render(createElement(Dt2TrialPreview, {
      key: 'trial', makeMock: () => createMockDt2Client(device),
    })))
    await settle()
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])
    expect(button('Undo').disabled).toBe(true)
    await click('Undo')
    expect(undo).not.toHaveBeenCalled()
  })
})

describe('mock INVENTORY wire record', () => {
  it('serves MWI plus its count and fixed-size big-endian entries by byte offset', async () => {
    const device = createMockDt2Device(async () => {})
    expect((await device.inventory(0)).data.slice(0, 4)).toEqual(Uint8Array.of(0x4d, 0x57, 0x49, 1))
    await device.tryInRam()
    const parts = await Promise.all([0, 16, 32, 48].map(offset => device.inventory(offset)))
    expect(parts.map(part => [part.offset, part.data.length])).toEqual([[0, 16], [16, 16], [32, 16], [48, 4]])
    const bytes = Uint8Array.from(parts.flatMap(part => [...part.data]))
    expect(bytes.slice(0, 4)).toEqual(Uint8Array.of(0x4d, 0x57, 0x49, 2))
    expect(bytes.slice(28, 36)).toEqual(Uint8Array.of(0xff, 0, 0x12, 0x34, 0xec, 0xa8, 0x72, 0x2f))
    expect(new TextDecoder().decode(bytes.slice(36, 52))).toBe('Chord Arp' + '\0'.repeat(7))
    const { client } = createMockDt2Client(device)
    await expect(client.read()).resolves.toMatchObject({
      status: 'confirmed',
      session: { continuity: 'first-read' },
      activeSet: { generation: 1, modules: [
        expect.objectContaining({ name: 'Track Names', source: 'saved' }),
        { id: 'eca8722f', layout: 0x1234, name: 'Chord Arp', source: 'trial-ram' },
      ] },
    })
    await expect(device.inventory(52)).rejects.toThrow('Invalid INVENTORY offset')
  })
})
