// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Dt2TrialPreview from './Dt2TrialPreview'
import { createMockDt2Device } from './dt2-trial-mock'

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
  const read = vi.spyOn(device, 'read')
  const undo = vi.spyOn(device, 'undo')
  await act(() => root.render(createElement(Dt2TrialPreview, { makeDevice: () => device })))
  expect(text()).toContain('Reading the box')
  expect(button('Try').disabled).toBe(true)
  await settle()
  return { read, undo }
}

describe('Digitakt II trial preview', () => {
  it('reads the box, tries in RAM and verifies that Undo restores the prior set', async () => {
    const { read } = await open()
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
    expect(read).toHaveBeenCalledTimes(3)
    expect(modules()).toEqual(['Track Names'])
    expect(text()).toContain('Previous set restored')
    expect(button('Try').disabled).toBe(false)
  })

  it.each([
    ['drop-before-restore', ['Track Names', 'Chord Arp'], 'Box checked.', false],
    ['drop-after-restore', ['Track Names'], 'Previous set restored', true],
  ] as const)('reads actual mock state after %s without replaying Undo', async (scenario, expected, message, undoDisabled) => {
    const { read, undo } = await open()
    await click('Try')
    await settle()
    const picker = container.querySelector('select')!
    await act(() => {
      picker.value = scenario
      picker.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await click('Undo')
    await settle()
    expect(read).toHaveBeenCalledTimes(2)
    expect(text()).toContain('USB disconnected')
    expect(text()).toContain('Last confirmed set')
    expect(text()).toContain('Undo result unknown')
    expect(text()).toContain('Last read base')
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])
    expect(button('Undo')).toBeUndefined()
    expect(button('Keep').disabled).toBe(true)

    await click('Reconnect')
    expect(button('Reconnect').disabled).toBe(true)
    expect(text()).toContain('Undo result unknown')
    expect(modules()).toEqual(['Track Names', 'Chord Arp'])
    await settle()
    expect(read).toHaveBeenCalledTimes(3)
    expect(undo).toHaveBeenCalledTimes(1)
    expect(text()).toContain('On the box')
    expect(text()).toContain(message)
    expect(text()).not.toContain('Undo result unknown')
    expect(modules()).toEqual(expected)
    expect(button('Undo').disabled).toBe(undoDisabled)
    expect(button('Keep').disabled).toBe(true)
  })
})
