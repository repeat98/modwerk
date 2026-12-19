// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { Dt2Link } from '../engine/elektron/dt2-unit-link'
import { parseMcLoad } from '../engine/elektron/mc-link'
import { u32 } from '../engine/elektron/link-wire'
import { Dt2Hub } from './Dt2Hub'

function sample(measured: number) {
  return parseMcLoad(Uint8Array.from([350, 480, 520, 20, 15001, 300000, 660000, 662000, measured, 0].flatMap(u32)))
}

it.each([0, 1, 374, 749, 750, 751])('shows DSP coverage for a window with %i measured blocks', async measured => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const node = document.createElement('div'), root = createRoot(node)
  const state = { status: 'ready', identity: { base: 'digitakt-ii@0.2.1', canSubmit: true, model: 'Digitakt II' } }
  const now = Date.now(), history = [{ at: now - 2000, load: sample(750) }, { at: now, load: sample(measured) }]
  const link = {
    start: () => () => {}, subscribe: () => () => {}, getState: () => state, kept: () => [],
    loadHistory: () => history, reading: () => ({ set: [], modules: null, load: history.at(-1)!.load }),
  } as unknown as Dt2Link
  const render = () => act(() => root.render(createElement(Dt2Hub, {
    view: 'status', link, sets: [], header: null, grid: null, onSelect() {}, onNew() {}, onSync() {}, onInstall() {}, onSetAction() {},
  })))
  try {
    await render()
    const avg = measured === 750 ? '45.0%' : '—', peak = measured > 0 && measured <= 750 ? '99.0%' : '—'
    expect(node.querySelector('.hub-cell-cpu strong')?.textContent).toBe('35.0%')
    expect(node.querySelector('.hub-cell-dsp1 strong')?.textContent).toBe(avg)
    expect(node.querySelector('.hub-cell-dsp2 strong')?.textContent).toBe(peak)
    const cells = [...node.querySelectorAll('.load-table tbody tr:last-child td')].map(cell => cell.textContent)
    expect(cells.slice(-3)).toEqual(['35.0%', avg, peak])
    if (measured && measured < 750) expect(node.textContent).toContain(measured + ' of 750 blocks measured')
    if (measured > 750) expect(node.textContent).toContain('Invalid block count')
    history.push({ at: now + 1, load: sample(750) })
    await render()
    expect(node.querySelector('.hub-cell-dsp1 strong')?.textContent).toBe('45.0%')
    expect(node.textContent).not.toContain('of 750 blocks measured')
    expect(node.textContent).not.toContain('Invalid block count')
  } finally {
    await act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
