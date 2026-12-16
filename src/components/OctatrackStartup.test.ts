// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { LinkState, OctatrackLink, UnitHealth } from '../engine/elekloader/octatrack-link'
import { useOctatrackHealth } from '../hooks/useOctatrackHealth'
import { OctatrackOverview } from './OctatrackOverview'

const ready: LinkState = { status: 'ready', identity: { base: 'a'.repeat(64), model: 'OCTATRACK MKI', canSubmit: true } }
const reading = (saved: number): UnitHealth => ({ state: 0, failed: 0, modules: 0, dsp: 0, intact: 0, ran: 0, cpu: 0, tracks1to4: 0,
  tracks5to8: 0, frameGap: 0, saved, savedCount: saved === 1 ? 2 : 0, live: saved === 1 ? 2 : 0, culprit: 0, refusal: 0 })
let container: HTMLDivElement, root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); vi.useRealTimers(); vi.unstubAllGlobals() })

function setup() {
  let state = ready
  const health = vi.fn<OctatrackLink['health']>()
  const link = { health, getState: () => state, start: () => () => {}, subscribe: () => () => {} } as unknown as OctatrackLink
  function Status() {
    return createElement(OctatrackOverview, { link, health: useOctatrackHealth(link), sets: [], active: false,
      inventory: { moduleIds: [], removedStockFx: [] }, onOpen() {}, onSync() {}, onSaveUnit() {}, onReport() {} })
  }
  const render = (next = ready) => act(() => { state = next; root.render(createElement(Status)) })
  return { render, health }
}

it('keeps checking a startup in progress and stops at the actual card result', async () => {
  const { render, health } = setup()
  health.mockResolvedValueOnce(reading(0)).mockResolvedValueOnce(reading(1))
  await render()
  expect(container.textContent).not.toContain('Nothing saved on it yet')
  expect(container.textContent).not.toContain('No modules on it.')
  expect(container.textContent).toContain('Checking the saved modules')
  await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
  expect(container.textContent).toContain('Restored at startup · 2 modules')
  await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
  expect(health).toHaveBeenCalledTimes(2)
})

it('discards the previous card reading when a unit with the same base reconnects', async () => {
  const { render, health } = setup()
  let finish!: (value: UnitHealth) => void
  const next = new Promise<UnitHealth>(resolve => { finish = resolve })
  health.mockResolvedValueOnce(reading(1)).mockReturnValueOnce(next)
  await render()
  await render({ status: 'idle' })
  await render()
  expect(container.textContent).not.toContain('Restored at startup')
  await act(async () => finish(reading(3)))
  expect(container.textContent).toContain('Skipped at startup')
})

it('stops asking on disconnect and reserves empty for a confirmed empty card', async () => {
  const { render, health } = setup()
  health.mockResolvedValueOnce(reading(0)).mockResolvedValueOnce(reading(2))
  await render()
  await render({ status: 'idle' })
  await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
  expect(health).toHaveBeenCalledOnce()
  await render()
  expect(container.textContent).toContain('Nothing saved on it yet')
  await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
  expect(health).toHaveBeenCalledTimes(2)
})

it('follows a failed write even if the live flags did not answer and waits for positive confirmation', async () => {
  const { render, health } = setup()
  const saved = { ...reading(7), savedCount: 2, live: 2 }
  health.mockResolvedValueOnce(reading(8)).mockResolvedValueOnce({ ...reading(8), card: 'failed' })
    .mockResolvedValueOnce({ ...saved, card: 'saved' })
  await render()
  expect(container.textContent).toContain('Saving failed')
  await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
  expect(health).toHaveBeenCalledTimes(2)
  expect(container.textContent).toContain('Saving failed')
  expect(container.textContent).not.toContain('Saved and checked')
  await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
  expect(container.textContent).toContain('Saved and checked · 2 modules')
  await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
  expect(health).toHaveBeenCalledTimes(3)
})

it('does not describe the old saved code as proof when the live flags are still unavailable', async () => {
  const { render, health } = setup()
  health.mockResolvedValueOnce(reading(8)).mockResolvedValueOnce({ ...reading(7), card: 'unknown' })
  await render()
  await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
  expect(container.textContent).toContain('Card save unconfirmed')
  expect(container.textContent).not.toContain('Saved and checked')
})

it('reports a set that cannot fit separately from a card write that will retry', async () => {
  const { render, health } = setup()
  health.mockResolvedValueOnce(reading(9))
  await render()
  expect(container.textContent).toContain('too large to save')
  expect(container.textContent).not.toContain('try again when stopped')
  await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
  expect(health).toHaveBeenCalledOnce()
})
