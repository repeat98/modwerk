// @vitest-environment jsdom
import { act, createElement, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { Dt2Link } from '../engine/elektron/dt2-unit-link'
import { Dt2BaseDialog } from './Dt2BaseDialog'

const read = vi.hoisted(() => vi.fn(async () => null))
vi.mock('../engine/elektron/dt2-link', async original => ({
  ...await original<typeof import('../engine/elektron/dt2-link')>(), withDt2: read,
}))

it('reserves an already connected Digitakt II before the first Setup view can poll it', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  HTMLDialogElement.prototype.showModal = () => {}
  HTMLDialogElement.prototype.close = () => {}
  HTMLElement.prototype.scrollTo = () => {}
  const name = 'Digitakt II'
  const link = new Dt2Link(async () => ({
    inputs: new Map([['i', { id: 'i', name, onmidimessage: null }]]),
    outputs: new Map([['o', { id: 'o', name, send() {} }]]),
  }))
  const root = createRoot(document.createElement('div'))
  try {
    await link.connect()
    expect(read).toHaveBeenCalledOnce()
    read.mockClear()
    await act(() => root.render(createElement(StrictMode, null, createElement(Dt2BaseDialog, {
      link, update: false, hostedBase: async () => undefined, onClose: () => {},
    }))))
    document.dispatchEvent(new Event('visibilitychange'))
    await link.retry()
    expect(read).not.toHaveBeenCalled()
  } finally {
    await act(() => root.unmount())
    vi.unstubAllGlobals()
  }
  await link.retry()
  expect(read).toHaveBeenCalledOnce()
})
