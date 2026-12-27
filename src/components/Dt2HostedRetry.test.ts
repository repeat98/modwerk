// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { Dt2Link } from '../engine/elektron/dt2-unit-link'
import { Dt2BaseDialog } from './Dt2BaseDialog'

vi.mock('../hooks/useDigiFirmware', () => ({ useDigiFirmware: () => ({ state: 'empty', hostedReleases: [] }) }))
vi.mock('../hooks/useDigiBuild', () => ({ useDigiBuild: () => ({ state: { phase: 'idle' } }) }))

it.each(['account', 'late', 'retry', 'back'] as const)('recovers the hosted Digitakt II installer after %s', async mode => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  HTMLDialogElement.prototype.showModal = () => {}
  HTMLDialogElement.prototype.close = () => {}
  HTMLElement.prototype.scrollTo = () => {}
  const node = document.createElement('div'), root = createRoot(node)
  const request = vi.fn(async () => ({ inputs: new Map(), outputs: new Map() }))
  const link = new Dt2Link(request, async () => false)
  let resolve!: (image: ArrayBuffer) => void, reject!: (error: Error) => void
  const pending = new Promise<ArrayBuffer>((done, fail) => { resolve = done; reject = fail })
  const hosted = vi.fn().mockReturnValueOnce(pending).mockResolvedValue(new ArrayBuffer(16))
  const draw = (member = true) => act(async () => root.render(createElement(Dt2BaseDialog, {
    link, update: mode !== 'account', hostedBase: member ? hosted : undefined, onClose: () => {}, request,
  })))
  const click = (name: string) => act(async () => {
    const button = [...node.querySelectorAll('button')].find(item => item.textContent?.includes(name))
    expect(button?.disabled, name).toBe(false)
    button!.click()
  })
  try {
    await draw()
    if (mode === 'account') await click('Show me how')
    await act(() => node.querySelector<HTMLInputElement>('.risk-accept input')!.click())
    expect(hosted).not.toHaveBeenCalled()
    await click('Continue')
    expect(hosted).toHaveBeenCalledOnce()
    if (mode === 'retry') {
      await act(async () => { reject(new Error('Interrupted download')) })
      expect(node.textContent).toContain('Interrupted download')
      await click('Retry download')
      expect(hosted).toHaveBeenCalledTimes(2)
      expect(node.textContent).not.toContain('Interrupted download')
      expect(node.textContent).toContain('SHA-256 verified')
    } else {
      if (mode === 'account') await draw(false)
      if (mode === 'late') await click('Build from an OS')
      if (mode === 'back') await click('Back')
      await act(async () => { resolve(new ArrayBuffer(16)) })
      expect(node.textContent).not.toContain('SHA-256 verified')
      expect(node.textContent).not.toContain('Downloading and checking')
      if (mode === 'back') {
        await click('Continue')
        expect(hosted).toHaveBeenCalledTimes(2)
        expect(node.textContent).toContain('SHA-256 verified')
      } else {
        expect(node.querySelector('input[type="file"]')).not.toBeNull()
        expect(hosted).toHaveBeenCalledOnce()
      }
    }
    expect(request).not.toHaveBeenCalled()
  } finally {
    await act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
