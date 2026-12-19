// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DT2_BASE_VERSION } from '../engine/elektron/dt2-base'
import { DT2_PACKAGES } from '../engine/elektron/dt2-module-set'
import type { Dt2Link } from '../engine/elektron/dt2-unit-link'
import { Dt2Sync } from './Dt2Hub'

const row = DT2_PACKAGES.find(item => item.id === 'chord-arp')!
const bytes = Uint8Array.from(readFileSync('public/' + row.path))
const update = vi.fn(async () => {})
const state = { status: 'ready', identity: { base: 'digitakt-ii@' + DT2_BASE_VERSION, model: 'Digitakt II', canSubmit: true } }
const link = {
  start: () => () => {}, subscribe: () => () => {}, getState: () => state, installModules: update,
  kept: () => [{ id: row.module, on: true, live: true, sha: '00'.repeat(16) }],
} as unknown as Dt2Link
let root: Root, container: HTMLDivElement
const button = (label: string) => [...container.querySelectorAll('button')].find(item => item.textContent === label)!
const click = (label: string) => act(async () => button(label).click())
function pending() {
  let finish!: (response: Response) => void
  const result = new Promise<Response>(resolve => { finish = resolve })
  return { result, finish: () => act(async () => finish(new Response(bytes))) }
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  update.mockClear()
  container = document.createElement('div')
  root = createRoot(container)
  await act(() => root.render(createElement(Dt2Sync, { link, onClose() {}, onEdit() {}, onInstallBase() {} })))
})
afterEach(async () => { await act(() => root.unmount()); vi.unstubAllGlobals() })

it.each(['offline', 'refused', 'interrupted', 'damaged'])('retries a %s download from the same review before USB', async reason => {
  let retry = false
  vi.stubGlobal('fetch', async () => {
    if (retry) return new Response(bytes)
    if (reason === 'refused') return new Response(null, { status: 403 })
    if (reason === 'damaged') return new Response(new Uint8Array(bytes.length))
    if (reason === 'interrupted') return { ok: true, arrayBuffer: async () => { throw new Error('incomplete') } }
    throw new TypeError('network failure')
  })
  const dialog = container.querySelector('dialog')
  await click('Update modules')
  expect(update).not.toHaveBeenCalled()
  const message = container.querySelector('[role=alert]')?.textContent
  expect(message).toContain(row.name)
  expect(message).toContain('Nothing was sent')
  expect(button('Update modules').disabled).toBe(false)
  retry = true
  await click('Update modules')
  expect(container.querySelector('dialog')).toBe(dialog)
  expect(update).toHaveBeenCalledOnce()
  expect(update).toHaveBeenCalledWith('Update installed modules', [{ module: row.id, data: bytes }])
})

it('cancels a stalled download and ignores a late reply even during the next attempt', async () => {
  const first = pending(), second = pending()
  const requests = vi.fn().mockReturnValueOnce(first.result).mockReturnValueOnce(second.result)
  vi.stubGlobal('fetch', requests)
  await click('Update modules')
  expect(button('Cancel').disabled).toBe(false)
  await click('Cancel')
  expect(requests.mock.calls[0][1].signal.aborted).toBe(true)
  await click('Update modules')
  await first.finish()
  expect(requests.mock.calls[1][1].signal.aborted).toBe(false)
  expect(update).not.toHaveBeenCalled()
  await second.finish()
  expect(update).toHaveBeenCalledOnce()
})

it('abandons pending downloads when the guide closes', async () => {
  const held = pending(), request = vi.fn().mockReturnValue(held.result)
  vi.stubGlobal('fetch', request)
  await click('Update modules')
  await act(() => root.render(null))
  expect(request.mock.calls[0][1].signal.aborted).toBe(true)
  await held.finish()
  expect(update).not.toHaveBeenCalled()
})
