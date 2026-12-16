// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { OctatrackLink } from '../engine/elekloader/octatrack-link'
import { HiatusContext } from './hiatus-context'
import { OctatrackBackups } from './OctatrackBackups'

afterEach(() => vi.unstubAllGlobals())

it.each(['open', 'paused'] as const)('explains the limits of a backup without sending a player to update (%s)', async mode => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const state = { status: 'ready', identity: { canSubmit: true } }
  const link = { start: () => {}, getState: () => state, subscribe: () => () => {}, savedBackup: vi.fn(async () => undefined) } as unknown as OctatrackLink
  const container = document.createElement('div'), root = createRoot(container)
  try {
    await act(() => root.render(createElement(HiatusContext.Provider, { value: mode }, createElement(OctatrackBackups, { link }))))
    const section = container.querySelector('[aria-labelledby="backup-card-title"]')!
    await act(async () => section.querySelector('button')!.click())
    expect(link.savedBackup).toHaveBeenCalledOnce()
    const result = section.querySelector('[role="status"]')!.textContent
    expect(result).toContain('Released Octatrack bases')
    expect(result).not.toMatch(/newer|update|upgrade/i)
    expect(section.querySelector('p')!.textContent).toContain('projects or samples')
  } finally { await act(() => root.unmount()) }
})
