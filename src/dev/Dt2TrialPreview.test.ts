// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Dt2TrialPreview from './Dt2TrialPreview'
import { createMockDt2Device, readDt2Snapshot } from './dt2-trial-mock'

let container: HTMLElement
let root: Root
const text = () => container.textContent
const button = (name: string) => [...container.querySelectorAll('button')].find(item => item.textContent === name)!
const click = (name: string) => act(() => button(name).click())
const settle = () => act(() => vi.runAllTimersAsync())
const modules = () => [...container.querySelectorAll('.hub-unit-modules strong')].map(item => item.textContent)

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

async function open() {
  const device = createMockDt2Device()
  const ident = vi.spyOn(device, 'ident')
  const hello = vi.spyOn(device, 'hello')
  const inventory = vi.spyOn(device, 'inventory')
  const undo = vi.spyOn(device, 'undo')
  await act(() => root.render(createElement(Dt2TrialPreview, { makeDevice: () => device })))
  expect(text()).toContain('Reading the box')
  expect(button('Try').disabled).toBe(true)
  await settle()
  return { device, ident, hello, inventory, undo }
}

async function setScenario(value: string) {
  const picker = container.querySelector('select')!
  await act(() => {
    picker.value = value
    picker.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

describe('Digitakt II trial preview', () => {
  it('reads the box, tries in RAM and verifies that Undo restores the prior set', async () => {
    const { ident, hello, inventory } = await open()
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
    expect(ident).toHaveBeenCalledTimes(3)
    expect(hello).toHaveBeenCalledTimes(3)
    expect(inventory.mock.calls.flat()).toEqual([0, 16, 0, 16, 32, 48, 0, 16])
    expect(modules()).toEqual(['Track Names'])
    expect(text()).toContain('Previous set restored')
    expect(button('Try').disabled).toBe(false)
  })

  it.each([
    ['drop-before-restore', ['Track Names', 'Chord Arp'], 'Box checked.', false],
    ['drop-after-restore', ['Track Names'], 'Previous set restored', true],
  ] as const)('reads actual mock state after %s without replaying Undo', async (scenario, expected, message, undoDisabled) => {
    const { ident, hello, inventory, undo } = await open()
    await click('Try')
    await settle()
    await setScenario(scenario)
    await click('Undo')
    await settle()
    expect(hello).toHaveBeenCalledTimes(2)
    expect(text()).toContain('USB disconnected')
    expect(text()).toContain('Last confirmed set')
    expect(text()).toContain('Undo result unknown')
    expect(text()).toContain('Last read base')
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])
    expect(button('Undo')).toBeUndefined()
    expect(button('Keep').disabled).toBe(true)

    ident.mockClear()
    hello.mockClear()
    inventory.mockClear()
    await click('Reconnect')
    expect(button('Reconnect').disabled).toBe(true)
    expect(text()).toContain('Undo result unknown')
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])
    await settle()
    expect(ident).toHaveBeenCalledOnce()
    expect(hello).toHaveBeenCalledOnce()
    expect(ident.mock.invocationCallOrder[0]).toBeLessThan(hello.mock.invocationCallOrder[0])
    expect(hello.mock.invocationCallOrder[0]).toBeLessThan(inventory.mock.invocationCallOrder[0])
    expect(inventory.mock.calls.flat()).toEqual(undoDisabled ? [0, 16] : [0, 16, 32, 48])
    expect(undo).toHaveBeenCalledTimes(1)
    expect(text()).toContain('On the box')
    expect(text()).toContain(message)
    expect(text()).not.toContain('Undo result unknown')
    expect(modules()).toEqual(expected)
    expect(button('Undo').disabled).toBe(undoDisabled)
    expect(button('Keep').disabled).toBe(true)
  })

  it('keeps the last confirmed list through unknown HELLO and incomplete INVENTORY', async () => {
    const { device, hello, inventory } = await open()
    await click('Try')
    await settle()
    await setScenario('drop-after-restore')
    await click('Undo')
    await settle()

    const lastHello = await hello.mock.results.at(-1)!.value
    hello.mockResolvedValueOnce({ ...lastHello, activeKnown: false, active: null })
    inventory.mockClear()
    await click('Reconnect')
    await settle()
    expect(inventory).not.toHaveBeenCalled()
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
    [{ session: '99'.repeat(32) }, 'Box restarted'],
    [{ active: '99'.repeat(32) }, 'Box checked'],
  ] as const)('uses HELLO to qualify the Undo result with %j', async (field, result) => {
    const { hello } = await open()
    const normal = await hello.mock.results.at(-1)!.value
    await click('Try')
    await settle()
    await setScenario('drop-after-restore')
    await click('Undo')
    await settle()
    hello.mockResolvedValueOnce({ ...normal, ...field })
    await click('Reconnect')
    await settle()
    expect(text()).toContain(result)
    expect(text()).not.toContain('Previous set restored')
    expect(modules()).toEqual(['Track Names'])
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
    expect((await readDt2Snapshot(device)).modules[1]).toMatchObject({ module: 'eca8722f', layout: 0x1234, name: 'Chord Arp' })
    await expect(device.inventory(52)).rejects.toThrow('Invalid INVENTORY offset')
  })
})
