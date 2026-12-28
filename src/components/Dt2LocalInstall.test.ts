// @vitest-environment jsdom
import { act, createElement, Fragment } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { LinkState } from '../engine/elekloader/octatrack-link'
import type { Dt2Link } from '../engine/elektron/dt2-unit-link'
import { Dt2Hub, Dt2SidebarItem } from './Dt2Hub'

const plan = vi.hoisted(() => ({ version: 'TEST', previous: { bytes: 130, crc: 11 } }))
vi.mock('../engine/elektron/dt2-local-install', async importOriginal => ({
  ...await importOriginal<typeof import('../engine/elektron/dt2-local-install')>(), localInstall: plan,
}))

it('offers the local update only on its predecessor, including the header and sidebar', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container), onInstall = vi.fn()
  async function render(crc?: number) {
    const state: LinkState = crc ? { status: 'ready', identity: { base: 'digitakt-ii@0.2.1', model: 'Digitakt II', canSubmit: true, dt2Build: 'replace' } } : { status: 'stock' }
    const link = {
      getState: () => state, subscribe: () => () => {}, start: () => () => {}, kept: () => [], loadHistory: () => [],
      reading: () => crc ? { identity: { set: { bytes: 130, crc }, fx: {}, release: false } } : undefined,
    } as unknown as Dt2Link
    await act(() => root.render(createElement(Fragment, null,
      createElement(Dt2SidebarItem, { link, current: true, onInstall }),
      createElement(Dt2Hub, { view: 'setup', link, sets: [], header: null, grid: null, onInstall,
        onSelect() {}, onNew() {}, onSync() {}, onSetAction() {} }))))
    return [...container.querySelectorAll('button')].filter(b => /^(Install|Update) the base/.test(b.textContent ?? ''))
  }
  try {
    expect(await render()).toHaveLength(0)
    expect(await render(99)).toHaveLength(0)
    const buttons = await render(11)
    expect(buttons.length).toBeGreaterThan(0)
    expect(buttons.every(button => button.textContent === 'Update the base')).toBe(true)
    await act(() => buttons[0].click())
    expect(onInstall).toHaveBeenCalledOnce()
  } finally {
    await act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
