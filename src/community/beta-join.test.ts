// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useBetaPlaces, type BetaPlaces } from './beta-join'
import { BETA_TESTER_LIMIT } from '../config/beta-invitation'

const mocks = vi.hoisted(() => ({ api: vi.fn() }))
vi.mock('./api', () => ({ api: mocks.api }))
let root: Root, container: HTMLDivElement, seen: (BetaPlaces | null)[] = []
function Probe({ enabled }: { enabled: boolean }) { seen.push(useBetaPlaces(enabled)); return null }
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.clearAllMocks(); seen = []
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals() })

it('reads the open places and the pool size, and asks nothing for testers', async () => {
  mocks.api.mockResolvedValue({ placesLeft: 100, limit: 140 })
  await act(() => root.render(createElement(Probe, { enabled: false })))
  expect(mocks.api).not.toHaveBeenCalled()
  expect(seen.at(-1)).toBeNull()
  await act(() => root.render(createElement(Probe, { enabled: true })))
  expect(mocks.api).toHaveBeenCalledWith('/auth/beta-join', expect.anything())
  expect(seen.at(-1)).toEqual({ placesLeft: 100, limit: 140 })
  await act(() => root.render(createElement(Probe, { enabled: false })))
  expect(seen.at(-1)).toBeNull()
})

it('takes the bundled pool size from a Worker that sends only the open places, and stays unknown when it fails', async () => {
  mocks.api.mockResolvedValueOnce({ placesLeft: 3 })
  await act(() => root.render(createElement(Probe, { enabled: true })))
  expect(seen.at(-1)).toEqual({ placesLeft: 3, limit: BETA_TESTER_LIMIT })
  await act(() => root.unmount()); root = createRoot(container); seen = []
  mocks.api.mockRejectedValueOnce(new Error('offline'))
  await act(() => root.render(createElement(Probe, { enabled: true })))
  expect(seen.at(-1)).toBeNull()
})
