// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { DT2_INSTALL_PATH, DT2_PIN } from '../engine/elektron/dt2-base-catalog'
import type { Call } from '../engine/elektron/builder-protocol'
import { useDigiBuild } from './useDigiBuild'

const account = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('../community/member-access', () => ({ requireBuildAccount: account }))
vi.mock('../engine/elekloader/machine-build', () => { throw new Error('The general catalogue is unavailable') })

it('prepares just the pinned Digitakt II base without the general catalogue', async () => {
  const calls: Call[] = []
  const block = new Uint8Array(8)
  const file = Object.assign(new File([block], 'OS.syx'), { arrayBuffer: async () => block.buffer })
  const path = 'core/' + DT2_PIN.file
  class LocalWorker {
    onmessage?: (message: { data: unknown }) => void
    terminate() {}
    postMessage(message: Call) {
      calls.push(message)
      const results: Record<string, unknown> = {
        init: {}, set_stock: { ok: true, dev: { key: 'digitakt-mk2' }, os: DT2_PIN.os },
        mods: [{ builtin: true, id: 'core', fits: true, path, file: DT2_PIN.file }], check: { ok: true },
      }
      const result = results[message.call]
      queueMicrotask(() => this.onmessage?.({ data: { id: message.id, ok: true, result } }))
    }
  }
  vi.stubGlobal('Worker', LocalWorker)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  function Guide() {
    const { state, check } = useDigiBuild('digitakt-ii', file, DT2_PIN.os, [], undefined, true)
    return createElement('button', { onClick: check }, state.phase)
  }
  try {
    await act(async () => { root.render(createElement(Guide)) })
    expect(calls).toEqual([])
    await act(async () => { container.querySelector('button')!.click() })
    expect(account).toHaveBeenCalledOnce()
    expect(container.textContent).toBe('ready')
    expect(calls.map(c => c.call)).toEqual(['init', 'set_stock', 'mods', 'check'])
    expect(calls[0].args).toEqual({ base: new URL(DT2_INSTALL_PATH, document.baseURI).href, catalog: 'catalog.json' })
    expect(calls.at(-1)?.args).toEqual({ enabled: [path] })
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})
