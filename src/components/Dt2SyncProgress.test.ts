// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { CommunityContext, emptySession } from '../community/context'
import type { LinkState } from '../engine/elekloader/octatrack-link'
import type { UnitLink } from '../engine/unit-link'
import { DT2_BASE_VERSION } from '../engine/elektron/dt2-base'
import { dt2Inventory } from '../engine/elektron/dt2-module-set'
import { LoadDialog } from './LoadDialog'
import { DT2_SYNC } from './sync-machine'

it('keeps the same bar and Cancel button while sending and saving three modules', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  const rootNode = document.createElement('div'), root = createRoot(rootNode)
  const identity = { model: 'Digitakt II', canSubmit: true, base: 'digitakt-ii@' + DT2_BASE_VERSION }
  const link = { getState: (): LinkState => state, subscribe: () => () => {}, start: () => () => {} } as unknown as UnitLink
  const set = { name: 'Live', moduleIds: ['euclidean-scale', 'track-names', 'chord-arp'] }
  let state: LinkState = { status: 'ready', identity }
  const render = () => act(() => root.render(createElement(CommunityContext.Provider,
    { value: { session: emptySession, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} } },
    createElement(LoadDialog, { link, machine: DT2_SYNC, set, inventory: dt2Inventory([]), onClose() {}, onInstallBase() {}, onEdit() {} }))))
  try {
    await render()
    expect(rootNode.querySelectorAll('.load-change img')).toHaveLength(3)
    let bar: Element | null = null, cancel: HTMLButtonElement | null = null
    for (const [i, id] of set.moduleIds.entries()) {
      for (const status of ['sending', 'finishing'] as const) {
        const progress = (i + (status === 'sending' ? 0 : 0.5)) / 3
        state = { status, identity, progress, syncItem: { id, position: i + 1, total: 3 } }
        await render()
        bar ??= rootNode.querySelector('[role=progressbar]')
        cancel ??= rootNode.querySelector<HTMLButtonElement>('.base-install-footer button')
        expect(rootNode.querySelector('[role=progressbar]')).toBe(bar)
        expect(bar?.getAttribute('aria-valuenow')).toBe(String(Math.round(progress * 100)))
        expect(rootNode.querySelector('.base-install-footer button')).toBe(cancel)
        expect(cancel?.disabled).toBe(status === 'finishing')
        expect(rootNode.querySelector('.load-position')?.textContent).toBe((i + 1) + ' of 3')
        expect(rootNode.querySelector('.load-transfer strong')?.textContent).toBe(DT2_SYNC.moduleName(id))
      }
    }
  } finally { await act(() => root.unmount()); vi.unstubAllGlobals() }
})
