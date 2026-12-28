// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Dt2Link } from '../engine/elektron/dt2-unit-link'
import { pack7, u32 } from '../engine/elektron/link-wire'
import type { MidiIn, MidiOut } from '../engine/elektron/os-upgrade-midi'
import { Dt2Hub } from './Dt2Hub'

function meter() {
  const name = 'Digitakt II'
  const input: MidiIn = { id: 'i', name, onmidimessage: null }
  const sample = { ticks: 200, windows: 5, cycles: 300000, crc: 123, reads: 0 }
  const output: MidiOut = { id: 'o', name, send(data) {
    sample.reads++
    const cmd = data[7]
    const payload = cmd === 1 ? [1, 0, 0, sample.ticks, ...Array(12).fill(0), sample.crc, 456, 1, 0x201].flatMap(u32)
      : cmd === 0x23 ? [100, 150, 200, sample.windows, 5000, sample.cycles, 400000, 500000, 750, 0].flatMap(u32)
      : cmd === 0x35 ? pack7(new Uint8Array(8)) : null
    queueMicrotask(() => input.onmidimessage?.({ data: Uint8Array.from([
      0xf0, 0x7d, 0x4d, 0x57, 0x4c, 1, data[6], cmd | 0x40, payload ? 0 : 2, ...payload ?? [], 0xf7,
    ]) }))
  } }
  const access = Object.assign(new EventTarget(), {
    inputs: new Map([['i', input]]), outputs: new Map([['o', output]]),
  })
  return { link: new Dt2Link(async () => access), sample, access, output }
}

let root: Root, container: HTMLDivElement
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(10000)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); vi.useRealTimers(); vi.unstubAllGlobals() })
async function open() {
  const unit = meter()
  await unit.link.connect()
  await act(() => root.render(createElement(Dt2Hub, {
    view: 'status', link: unit.link, sets: [], header: null, grid: null, onSelect() {}, onNew() {}, onSync() {}, onInstall() {}, onSetAction() {},
  })))
  return unit
}
const clear = () => [...container.querySelectorAll('button')].find(item => item.textContent === 'Clear')!
const rows = () => container.querySelectorAll('.load-table tbody tr')
const dsp = () => container.querySelector('.hub-cell-dsp1 strong')?.textContent
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

it('clears only the displayed history, without sending a command or losing the connection', async () => {
  const { link, sample } = await open()
  expect(dsp()).toBe('45.0%')
  const before = link.getState(), requests = sample.reads
  await act(() => clear().click())
  expect(clear().disabled).toBe(true)
  expect(rows()).toHaveLength(0)
  expect(link.loadHistory()).toHaveLength(0)
  expect(link.getState()).toBe(before)
  expect(sample.reads).toBe(requests)
  sample.windows++
  sample.cycles = 200000
  await tick(4000)
  expect(rows()).toHaveLength(1)
  expect(dsp()).toBe('30.0%')
})

it('expires stale readings even when MIDI answers, then resumes without plotting a frozen window', async () => {
  const { sample } = await open()
  await tick(8000)
  expect(dsp()).toBe('—')
  expect(rows()).toHaveLength(1)
  expect(container.textContent).not.toContain('300k of')
  vi.setSystemTime(320000)
  await tick(2000)
  expect(rows()).toHaveLength(0)
  sample.windows++
  await tick(4000)
  expect(dsp()).toBe('45.0%')
  expect(rows()).toHaveLength(1)
})

it.each(['restart', 'base', 'port'])('starts fresh after a change of %s', async reason => {
  const { link, sample, access, output } = await open()
  await tick(2000)
  sample.cycles = 100000
  if (reason === 'restart') sample.ticks = 1
  if (reason === 'base') sample.crc++
  if (reason === 'port') {
    access.outputs.set('o', { ...output })
    access.dispatchEvent(new Event('statechange'))
  }
  await act(async () => { await link.retry() })
  await tick(2000)
  expect(rows()).toHaveLength(1)
  expect(dsp()).toBe('15.0%')
  expect(container.querySelector('.load-highest')?.textContent).not.toContain('45.0%')
})

it('retains the newest reading when the browser gives two samples one timestamp', async () => {
  const { link, sample } = meter()
  await link.connect()
  sample.windows++
  sample.cycles = 100000
  await link.retry()
  expect(link.loadHistory()).toHaveLength(1)
  expect(link.loadHistory()[0].load?.dsp?.windowCycles).toBe(100000)
})
