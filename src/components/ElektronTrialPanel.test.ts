// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { DEVICES_BY_ID } from '../devices/registry'
import type { ConfirmedTrialReading, ElektronTrialClient, TrialActionResult } from '../engine/elektron/elektron-trial-client'
import { ElektronTrialPanel } from './ElektronTrialPanel'

const reading = (machine: ConfirmedTrialReading['build']['machine']): ConfirmedTrialReading => ({
  status: 'confirmed',
  build: { machine, os: '1.12', digest: '1'.repeat(64) },
  session: { id: machine, continuity: 'first-read' },
  capabilities: { try: true, undo: true, keep: false },
  activeSet: { phase: 'normal', digest: '2'.repeat(64), generation: 0, modules: [] },
})

it('uses the supplied device and trial name and ignores a previous client’s pending action', async () => {
  let acknowledge!: (result: TrialActionResult) => void
  const pending = new Promise<TrialActionResult>(resolve => { acknowledge = resolve })
  const first: ElektronTrialClient = {
    read: vi.fn(async () => reading('digitakt-ii')),
    reconnect: vi.fn(),
    tryInRam: () => pending,
    undo: vi.fn(),
  }
  const next: ElektronTrialClient = {
    read: async () => reading('digitone-ii'),
    reconnect: vi.fn(),
    tryInRam: vi.fn(),
    undo: vi.fn(),
  }
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  try {
    await act(() => root.render(createElement(ElektronTrialPanel, {
      client: first, device: DEVICES_BY_ID['digitakt-ii'], route: 'digitakt-ii/unit', trialModuleName: 'First trial',
    })))
    const tryButton = [...host.querySelectorAll('button')].find(button => button.textContent === 'Try')!
    await act(() => tryButton.click())
    expect(host.textContent).toContain('Loading First trial into RAM.')

    await act(() => root.render(createElement(ElektronTrialPanel, {
      client: next, device: DEVICES_BY_ID['digitone-ii'], route: 'digitone-ii/unit', trialModuleName: 'Second trial',
    })))
    await act(() => acknowledge('acknowledged'))
    expect(first.read).toHaveBeenCalledTimes(1)
    expect(host.querySelector('h1')?.textContent).toBe('Your Digitone II')
    expect(host.textContent).toContain('Try Second trial')
    expect(host.querySelector('nav a[aria-current="page"]')?.getAttribute('href')).toBe('#digitone-ii/unit')
  } finally {
    await act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
