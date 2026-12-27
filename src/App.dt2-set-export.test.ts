// @vitest-environment jsdom
// Set actions → Export JSON on the Digitakt II page, through the whole App: the saved sets come from browser storage,
// the row's own ⋯ menu is clicked, and the downloaded Blob is read back. The row's machine decides the file's format,
// even while another machine's set is the one being edited, and exporting changes no selection.
// No unit, MIDI, network or firmware: the Octatrack base check is a stand-in that answers for a 4-byte placeholder.
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { CommunityContext } from './community/context'
import type { Session } from './community/api'
import { newConfiguration, type Configuration } from './config/workspace'
import { parseDigiSelection } from './config/digi-selection'
import { trackUsage } from './community/usage'
import { parseSelection } from './config/selection'
import { deviceStore, openDeviceDatabase } from './storage/device'
import { fresh } from './engine/elektron/store'
import { MACHINE_DEVICE } from './engine/elekloader/machine-build'

const state = vi.hoisted(() => ({ otBase: false, serializerFails: false }))
vi.hoisted(() => {
  window.matchMedia = (query: string) => ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true }) as unknown as MediaQueryList
})
vi.mock('./engine/protocol', async original => ({ ...await original<typeof import('./engine/protocol')>(), USB_LINK: false }))
// The Octatrack OS check runs in a worker on the real file; here it answers as a verified OS 1.40C when a placeholder is saved.
vi.mock('./hooks/firmware-client', async original => {
  const { BASE_FIRMWARE } = await import('./engine/base')
  return { ...await original<typeof import('./hooks/firmware-client')>(), createLazyFirmwareClient: () => ({
    inspect: async (file: File) => ({ name: file.name, bytes: BASE_FIRMWARE.bytes, sha256: BASE_FIRMWARE.sha256, version: BASE_FIRMWARE.version }),
    buildBase: async () => { throw new Error('no builds in this test') }, clear: async () => {}, dispose: () => {},
  }) }
})
// Counts stay on this computer; the test reads which events the App recorded.
vi.mock('./community/usage', async original => ({ ...await original<typeof import('./community/usage')>(), trackUsage: vi.fn() }))
// The Digitakt II backup code loads on the first export. It can fail to load (a stale or offline chunk) or fail to write the file.
const digiSelection = vi.hoisted(() => async (original: () => Promise<typeof import('./config/digi-selection')>) => {
  const real = await original()
  return { ...real, downloadDigiSelection: (...args: Parameters<typeof real.downloadDigiSelection>) => {
    if (state.serializerFails) throw new Error('Unknown module: lost-module')
    return real.downloadDigiSelection(...args)
  } }
})
vi.mock('./config/digi-selection', digiSelection)
/** The next load of the backup code fails as a chunk the browser cannot fetch; `restore` makes it load again. */
let loadFailed = false
const failLoad = () => { loadFailed = true; vi.doMock('./config/digi-selection', () => { throw new Error('Failed to fetch dynamically imported module: digi-selection.js') }); vi.resetModules() }
const restoreLoad = () => { loadFailed = false; vi.doMock('./config/digi-selection', digiSelection); vi.resetModules() }
// Browser storage hands back a 4-byte placeholder as the saved Octatrack OS when the test asks for one; no OS file is used.
vi.mock('./storage/device', async original => {
  const real = await original<typeof import('./storage/device')>()
  return { ...real, deviceStore: (db: IDBDatabase) => ({ ...real.deviceStore(db),
    readFirmware: async (machine = 'octatrack') => state.otBase && machine === 'octatrack' ? { name: 'placeholder.bin', blob: new Blob([new Uint8Array(4)]) } : undefined }) }
})

const tester: Session = { available: true, admin: false, user: { id: 'tester', displayName: 'Tester', username: 'tester', avatar: null, verified: true, betaTester: true } }
const THREE = ['airwindows-chorus', 'mackity', 'phaser'], FOUR = ['chord-arp', 'euclidean-scale', 'mute-latch', 'track-names']
const EIGHT = [...FOUR, ...THREE, 'elastic']
const at = (minute: number) => new Date(Date.UTC(2026, 11, 19, 12, minute)).toISOString()

let root: Root, container: HTMLDivElement, blobs: Blob[], downloads: string[], errors: string[]
const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
const onError = (event: ErrorEvent) => { errors.push(event.error instanceof Error ? event.error.message : String(event.message)); event.preventDefault() }
beforeEach(() => {
  blobs = []; downloads = []; errors = []
  state.serializerFails = false
  vi.mocked(trackUsage).mockClear()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
  vi.stubGlobal('Worker', class { terminate = vi.fn() })
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: (blob: Blob) => { blobs.push(blob); return 'blob:test/' + blobs.length } })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => {} })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { if (this.download) downloads.push(this.download) })
  window.addEventListener('error', onError)
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  for (const name of ['scrollTo', 'scrollIntoView']) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value: () => {} })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => {
  await act(() => root.unmount()); container.remove()
  if (loadFailed) restoreLoad()
  window.removeEventListener('error', onError)
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: original.create })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: original.revoke })
  vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear()
  await new Promise<void>(resolve => { const request = indexedDB.deleteDatabase('octamod-device'); request.onsuccess = request.onerror = request.onblocked = () => resolve() })
})

async function withStore<T>(task: (store: ReturnType<typeof deviceStore>) => Promise<T>) {
  const db = await openDeviceDatabase()
  try { return await task(deviceStore(db)) } finally { db.close() }
}
/** Saves the sets as the site does and makes `activeId` the set being edited; `state.otBase` decides the saved Octatrack OS. */
const seed = (sets: Configuration[], activeId: string) => withStore(async store => {
  for (const set of sets) await store.saveConfiguration(set)
  await store.setActiveConfiguration(activeId)
})
async function open(hash: string) {
  window.location.hash = hash
  const value = { session: tester, loading: false, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} }
  await act(async () => root.render(createElement(CommunityContext.Provider, { value }, createElement(App))))
  await act(() => vi.dynamicImportSettled())
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)) })
  await act(() => vi.dynamicImportSettled())
}
const exported = () => vi.mocked(trackUsage).mock.calls.filter(([event]) => event === 'configuration_exported').length
const selectedRow = () => container.querySelector('.hub-set-list li.is-selected strong')?.textContent
/** Opens a row's ⋯ menu in the page's set list and chooses Export JSON. */
async function chooseExport(name: string) {
  const menu = await vi.waitFor(() => { const item = container.querySelector<HTMLButtonElement>(`.hub-set-list button[aria-label="${name} actions"]`); if (!item) throw new Error('no row ' + name); return item })
  await act(async () => menu.click())
  const choice = [...container.querySelectorAll<HTMLButtonElement>(`[role="group"][aria-label="${name} actions"] button`)].find(item => item.textContent === 'Export JSON')!
  expect(choice).toBeDefined()
  await act(async () => choice.click())
}
/** Exports a row and returns the downloaded file's text; the export is counted once, after the file was written. */
async function exportRow(name: string) {
  await chooseExport(name)
  expect(errors).toEqual([])
  await vi.waitFor(() => expect(blobs).toHaveLength(1))
  await vi.waitFor(() => expect(exported()).toBe(1))
  expect(container.querySelector('.file-error[role="alert"]')).toBeNull()
  return blobs[0].text()
}

describe('Digitakt II Set actions → Export JSON', () => {
  // A backup carries a mod-storage lock only where the machine has mod storage; the Digitakt II has none, so its file has no `storage`.
  it('has no mod-storage lock to carry for the Digitakt II', () => expect(() => fresh(MACHINE_DEVICE['digitakt-ii'])).toThrow('has no mod storage'))
  for (const ids of [THREE, FOUR, EIGHT]) for (const otMeta of [false, true]) {
    it(`exports ${ids.length} modules in the Digitakt II format, OT metadata ${otMeta ? 'present' : 'absent'}`, async () => {
      state.otBase = otMeta
      // The Octatrack set is the one being edited, and a newer Digitakt II set is the one its page shows.
      const ot = { ...newConfiguration('Live OT', THREE, true, undefined, 'octatrack'), createdAt: at(0), updatedAt: at(3) }
      const shown = { ...newConfiguration('Live DT2', ['mute-latch'], otMeta, undefined, 'digitakt-ii'), createdAt: at(1), updatedAt: at(2) }
      const lab = { ...newConfiguration('Lab', ids, otMeta, undefined, 'digitakt-ii'), createdAt: at(1), updatedAt: at(1) }
      await seed([ot, shown, lab], ot.id)
      const before = await withStore(store => store.listConfigurations()), stored = before.find(item => item.id === lab.id)!
      await open('#digitakt-ii/set')
      await vi.waitFor(() => expect(selectedRow()).toBe('Live DT2'))

      const raw = await exportRow('Lab')
      const data = JSON.parse(raw)
      expect(downloads).toEqual(['Lab.json'])
      expect({ app: data.app, schemaVersion: data.schemaVersion, device: data.device, name: data.name }).toEqual({ app: 'modwerk', schemaVersion: 1, device: 'digitakt-ii', name: 'Lab' })
      // Nothing of the Octatrack format or its base, and no package hash to read a version from.
      for (const key of ['base', 'options', 'validation']) expect(data).not.toHaveProperty(key)
      expect(raw).not.toMatch(/octamod|1\.40C|sha256|keepStockFx2/)
      expect(data.modules.map((module: { id: string }) => module.id).sort()).toEqual([...ids].sort())
      expect(Object.fromEntries(data.modules.map((module: { id: string; version: string }) => [module.id, module.version]))).toEqual(stored.moduleVersions)
      expect(data).not.toHaveProperty('storage')

      const back = parseDigiSelection(raw, 'digitakt-ii')
      expect(back).toEqual({ name: 'Lab', moduleIds: stored.moduleIds, moduleVersions: stored.moduleVersions, notes: [] })
      expect(() => parseDigiSelection(raw, 'digitakt')).toThrow('different machine')
      expect(() => parseSelection(raw)).toThrow('Choose an Octamod configuration backup.')

      // Exporting is not editing: the same set is shown, the Octatrack set is still the one being edited, nothing was rewritten.
      expect(selectedRow()).toBe('Live DT2')
      expect(window.location.hash).toBe('#digitakt-ii/set')
      expect(await withStore(store => store.activeConfiguration())).toBe(ot.id)
      expect(await withStore(store => store.listConfigurations())).toEqual(before)
    }, 20000)
  }

  for (const otMeta of [false, true]) it(`still exports an Octatrack row as an Octamod backup while a Digitakt II set is edited (OT base ${otMeta ? 'verified' : 'absent'})`, async () => {
    state.otBase = otMeta
    const ot = { ...newConfiguration('Live OT', THREE, true, undefined, 'octatrack'), createdAt: at(0), updatedAt: at(1) }
    const lab = { ...newConfiguration('Lab', FOUR, true, undefined, 'digitakt-ii'), createdAt: at(1), updatedAt: at(2) }
    await seed([ot, lab], lab.id)
    await open('#octatrack/set')
    const raw = await exportRow('Live OT')
    const data = JSON.parse(raw)
    expect(data.app).toBe('octamod')
    expect(data).not.toHaveProperty('device')
    expect(data.base?.version ?? null).toBe(otMeta ? '1.40C' : null)
    expect(parseSelection(raw).moduleIds.slice().sort()).toEqual([...THREE].sort())
    expect(() => parseDigiSelection(raw, 'digitakt-ii')).toThrow('Choose a Modwerk configuration backup.')
    expect(await withStore(store => store.activeConfiguration())).toBe(lab.id)
  }, 20000)

  it('a Digitakt II export offered to the Octatrack page’s Import JSON is refused and adds no set', async () => {
    state.otBase = false
    const ot = { ...newConfiguration('Live OT', THREE, true, undefined, 'octatrack'), createdAt: at(0), updatedAt: at(3) }
    const lab = { ...newConfiguration('Lab', THREE, true, undefined, 'digitakt-ii'), createdAt: at(1), updatedAt: at(1) }
    await seed([ot, lab], ot.id)
    await open('#digitakt-ii/set')
    const raw = await exportRow('Lab')
    await act(async () => root.unmount()); root = createRoot(container)
    await open('#octatrack/set')
    const input = container.querySelector<HTMLInputElement>('input[type="file"][aria-label="Import module set backup"]')!
    expect(input).not.toBeNull()
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([raw], 'Lab.json', { type: 'application/json' })] })
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
    await vi.waitFor(() => expect(container.querySelector('.file-error[role="alert"]')?.textContent).toBe('Choose an Octamod configuration backup.'))
    expect((await withStore(store => store.listConfigurations())).map(item => item.id)).toEqual([ot.id, lab.id])
  }, 20000)

  // A failed export says so where the musician clicked, saves no file, records no export and leaves the edited set alone.
  for (const failure of ['load', 'serializer'] as const) it(`a Digitakt II export whose ${failure === 'load' ? 'backup code fails to load' : 'serializer throws'} shows why, saves nothing and is not counted`, async () => {
    state.otBase = false
    const ot = { ...newConfiguration('Live OT', THREE, true, undefined, 'octatrack'), createdAt: at(0), updatedAt: at(3) }
    const shown = { ...newConfiguration('Live DT2', ['mute-latch'], false, undefined, 'digitakt-ii'), createdAt: at(1), updatedAt: at(2) }
    const lab = { ...newConfiguration('Lab', FOUR, false, undefined, 'digitakt-ii'), createdAt: at(1), updatedAt: at(1) }
    await seed([ot, shown, lab], ot.id)
    const before = await withStore(store => store.listConfigurations())
    await open('#digitakt-ii/set')
    await vi.waitFor(() => expect(selectedRow()).toBe('Live DT2'))
    // The code loaded for the page so far stays; only the next load of the backup code sees the failure.
    if (failure === 'load') failLoad(); else state.serializerFails = true
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    await chooseExport('Lab')
    await act(() => vi.dynamicImportSettled())
    const alert = await vi.waitFor(() => { const item = container.querySelector('.file-error[role="alert"]'); if (!item) throw new Error('no alert'); return item })
    expect(alert.textContent).toContain('Could not export Lab.')
    // The page passes on the reason it was given (the test runner rewords a failed load, a browser names the chunk).
    if (failure === 'serializer') expect(alert.textContent).toBe('Could not export Lab. Unknown module: lost-module')
    expect(logged).toHaveBeenCalled()
    expect(errors).toEqual([])
    expect(blobs).toEqual([])
    expect(downloads).toEqual([])
    expect(exported()).toBe(0)
    expect(selectedRow()).toBe('Live DT2')
    expect(window.location.hash).toBe('#digitakt-ii/set')
    expect(await withStore(store => store.activeConfiguration())).toBe(ot.id)
    expect(await withStore(store => store.listConfigurations())).toEqual(before)

    // The next export that works clears the message and is counted.
    if (failure === 'load') restoreLoad(); else state.serializerFails = false
    const data = JSON.parse(await exportRow('Lab'))
    expect({ app: data.app, device: data.device, name: data.name }).toEqual({ app: 'modwerk', device: 'digitakt-ii', name: 'Lab' })
  }, 20000)
})
