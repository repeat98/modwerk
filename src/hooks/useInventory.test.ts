// @vitest-environment jsdom
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useInventory } from './useOctatrackLink'
import type { Inventory } from '../config/inventory'
import type { LinkState, OctatrackLink } from '../engine/elekloader/octatrack-link'

const READY: LinkState = { status: 'ready', identity: { base: 'b', canSubmit: true, model: 'OT' }, active: 'a' }
let root: Root, container: HTMLDivElement, shown: Inventory | undefined
function unit(set: () => string | undefined) {
  let state = READY
  const listeners = new Set<() => void>()
  const link = { getState: () => state, liveSet: async () => set(), subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } } } as unknown as OctatrackLink
  return { link, update(next: LinkState) { state = next; listeners.forEach(fn => fn()) } }
}
function Harness({ link, read }: { link: OctatrackLink; read: () => Promise<Inventory> }) {
  const current = useInventory(link, read)
  useEffect(() => { shown = current }, [current])
  return null
}
const modules = (...moduleIds: string[]): Inventory => ({ moduleIds, removedStockFx: [] })
const flush = () => act(async () => { for (let i = 0; i < 5; ++i) await Promise.resolve() })
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.useFakeTimers(); shown = undefined
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear() })

it('reads again when the running set changed between the first read and the first poll', async () => {
  let set = 'empty'
  const device = unit(() => set), read = vi.fn(async () => set === 'empty' ? modules() : modules('x', 'y', 'z'))
  await act(async () => root.render(createElement(Harness, { link: device.link, read })))
  await flush()
  expect(shown?.moduleIds).toEqual([])
  set = 'three' // the unit's set came up after the first read, before the watcher's first poll
  await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
  await flush()
  expect(shown?.moduleIds).toEqual(['x', 'y', 'z'])
})

it('shows nothing from before an unplug while the reconnect reads again', async () => {
  const device = unit(() => 's')
  let answer: Inventory = modules()
  const read = vi.fn(() => Promise.resolve(answer))
  await act(async () => root.render(createElement(Harness, { link: device.link, read })))
  await flush()
  expect(shown?.moduleIds).toEqual([])
  await act(async () => device.update({ status: 'idle' }))
  answer = modules('x')
  read.mockImplementation(() => new Promise<Inventory>(() => {})) // the reconnect's read has not answered yet
  await act(async () => device.update(READY))
  await flush()
  expect(shown).toBeUndefined()
})
