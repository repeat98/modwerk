// @vitest-environment jsdom
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, onCommunityReconnect } from './api'
import { STABILITY_POLL_MS, useStability } from './useStability'

vi.mock('./api', () => ({ api: vi.fn(), onCommunityReconnect: vi.fn() }))
const answer = { generatedAt: '2026-11-30T12:00:00.000Z' }
let root: Root, container: HTMLDivElement, current: ReturnType<typeof useStability>, visible: boolean
const reconnectListeners = new Set<() => void>()
function Harness({ enabled = true }: { enabled?: boolean }) {
  const value = useStability(enabled)
  useEffect(() => { current = value }, [value])
  return null
}
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(api).mockResolvedValue(answer)
  reconnectListeners.clear()
  vi.mocked(onCommunityReconnect).mockImplementation(listener => { reconnectListeners.add(listener); return () => { reconnectListeners.delete(listener) } })
  visible = true
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visible ? 'visible' : 'hidden')
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
const render = (enabled = true) => act(async () => root.render(createElement(Harness, { enabled })))

it('reads every 30 seconds only while the tab is visible, and at once when it becomes visible or comes back online', async () => {
  await render()
  expect(api).toHaveBeenCalledWith('/stability', expect.objectContaining({ referrerPolicy: 'no-referrer' }))
  expect(vi.mocked(api).mock.calls[0][1]).not.toHaveProperty('method')
  expect(current).toMatchObject({ data: answer, error: '', loading: false })
  await act(() => vi.advanceTimersByTimeAsync(STABILITY_POLL_MS))
  expect(api).toHaveBeenCalledTimes(2)
  visible = false
  await act(() => vi.advanceTimersByTimeAsync(STABILITY_POLL_MS * 4))
  await act(() => document.dispatchEvent(new Event('visibilitychange')))
  expect(api).toHaveBeenCalledTimes(2)
  visible = true
  await act(() => document.dispatchEvent(new Event('visibilitychange')))
  expect(api).toHaveBeenCalledTimes(3)
  await act(() => window.dispatchEvent(new Event('online')))
  expect(api).toHaveBeenCalledTimes(4)
})

it('keeps the last answer beside an error and recovers when the community service reconnects', async () => {
  await render()
  vi.mocked(api).mockRejectedValueOnce(new Error('Couldn’t reach the Modwerk community service.'))
  await act(() => vi.advanceTimersByTimeAsync(STABILITY_POLL_MS))
  expect(current).toMatchObject({ data: answer, error: 'Couldn’t reach the Modwerk community service.' })
  await act(async () => { for (const listener of reconnectListeners) listener() })
  expect(current.error).toBe('')
  expect(api).toHaveBeenCalledTimes(3)
})

it('never starts a second read while one is still running, and aborts it on unmount', async () => {
  let finish = () => {}
  vi.mocked(api).mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(answer) }))
  await render()
  await act(() => document.dispatchEvent(new Event('visibilitychange')))
  await act(() => vi.advanceTimersByTimeAsync(STABILITY_POLL_MS - 1))
  expect(api).toHaveBeenCalledTimes(1)
  const signal = vi.mocked(api).mock.calls[0][1]!.signal!
  await act(() => root.unmount()); root = createRoot(container)
  expect(signal.aborted).toBe(true)
  expect(reconnectListeners.size).toBe(0)
  finish()
  await act(() => vi.advanceTimersByTimeAsync(STABILITY_POLL_MS * 2))
  expect(api).toHaveBeenCalledTimes(1)
})

it('waits for the community service before reading', async () => {
  await render(false)
  await act(() => vi.advanceTimersByTimeAsync(STABILITY_POLL_MS * 2))
  expect(api).not.toHaveBeenCalled()
  expect(current).toMatchObject({ data: null, loading: false })
  await render(true)
  expect(api).toHaveBeenCalledTimes(1)
})
