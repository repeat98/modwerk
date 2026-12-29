// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { moduleSetReview, USB_MODULE_IDS } from '../engine/elekloader/module-set'
import { OctatrackLink, type LinkState } from '../engine/elekloader/octatrack-link'
import { fakeSession, fakeUnit } from '../dev/octatrack-link-fake'
import { newConfiguration } from '../config/workspace'
import { USB_AUDIO_MODULE } from '../config/usb-audio'
import { SET_MODULE_LIMIT } from '../catalog/set-limit'
import { isModuleAvailable } from '../catalog/availability'
import { asBeta } from '../catalog/beta-fixture'
import { CommunityContext, emptySession } from '../community/context'
import type { Session } from '../community/api'
import { MODULES } from '../catalog/modules'
import { moduleCaution } from '../catalog/module-cautions'
import { LoadDialog } from './LoadDialog'
import type { Inventory } from '../config/inventory'

vi.mock('../engine/elekloader/module-set', async original => ({ ...await original<typeof import('../engine/elekloader/module-set')>(), moduleSetReview: vi.fn() }))
const review = vi.mocked(moduleSetReview)
const ids = USB_MODULE_IDS.filter(id => id !== USB_AUDIO_MODULE && isModuleAvailable(id)), over = SET_MODULE_LIMIT + 3
const inventory = { moduleIds: [], removedStockFx: [] }
const noChanges = { add: [], remove: [], stockOff: [], stockOn: [] }
const tester = { available: true, admin: false, user: { id: 'u1', username: 'tester', verified: true, betaTester: true } } as unknown as Session
let root: Root, container: HTMLDivElement, link: OctatrackLink, stop: () => void
const button = (text: string) => [...container.querySelectorAll('button')].find(element => element.textContent === text)
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  sessionStorage.clear(); localStorage.clear()
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
  const unit = fakeUnit(), actual = new OctatrackLink(unit.usb, fakeSession(unit))
  stop = actual.start()
  await vi.waitFor(() => expect(actual.getState().status).toBe('ready'))
  let state: LinkState = actual.getState()
  stop()
  link = { getState: () => state, subscribe: () => () => {}, start: () => () => {}, installModules: vi.fn(async () => { state = { ...state, notice: { tone: 'success', text: 'Done.' } } }), health: async () => undefined } as unknown as OctatrackLink
})
afterEach(async () => { await act(() => root.unmount()); container.remove(); stop(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
async function open(set: ReturnType<typeof newConfiguration>, session: Session = emptySession, onEdit = vi.fn(), putBack = false, comesBackOn: string[] = [], unit: Inventory = inventory, leftOut: string[] = []) {
  const prepareUpdate = vi.fn(async () => ({ name: set.name, changes: [] }))
  await act(() => root.render(createElement(CommunityContext.Provider, { value: { session, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} } },
    createElement(LoadDialog, { link, set, inventory: unit, putBack, comesBackOn, leftOut, prepareUpdate, onInstallBase() {}, onClose() {}, onEdit, onReport() {} }))))
  return { prepareUpdate, onEdit }
}

describe('putting modules back after a base update', () => {
  it('names the modules that were switched off, since they come back on', async () => {
    review.mockImplementation(target => ({ changes: { ...noChanges, add: target.moduleIds }, updates: [], needsSync: true, problem: undefined }))
    await open(newConfiguration('From my Octatrack', ['everb', 'tapeecho']), emptySession, vi.fn(), true, ['tapeecho'])
    expect(container.textContent).toContain('started without your modules')
    expect(container.textContent).toMatch(/Tape ?Echo was switched off on your Octatrack and comes back on\. To switch it off again, use PROJECT › MODWERK › MODULES after the sync\./i)
    await act(() => root.unmount()); root = createRoot(container)
    await open(newConfiguration('From my Octatrack', ['everb']), emptySession, vi.fn(), true)
    expect(container.textContent).not.toContain('switched off')
  })
  it('names a paused module it leaves out, and says how to get back one the site does not list', async () => {
    review.mockImplementation(target => ({ changes: { ...noChanges, add: target.moduleIds }, updates: [], needsSync: true, problem: undefined }))
    await open(newConfiguration('From my Octatrack', ['everb']), emptySession, vi.fn(), true, [], inventory, ['poly8', '0000002a'])
    expect(container.textContent).toContain('POLY8 is paused for now, so this sync leaves it out.')
    expect(container.textContent).toContain('One module isn’t on the site. Install it again from your computer after the sync.')
    expect(button('Sync to Octatrack')?.disabled).toBe(false)
  })
})

describe('syncing a set over the module limit', () => {
  it('opens a saved set with more modules, says how many to remove, and syncs once trimmed', async () => {
    review.mockImplementation(target => ({ changes: { ...noChanges, add: target.moduleIds }, updates: [], needsSync: true, problem: undefined }))
    const { prepareUpdate, onEdit } = await open(newConfiguration('Everything', ids.slice(0, over)))
    expect(container.textContent).toContain(`This set has ${over} modules; ${SET_MODULE_LIMIT} is the limit for now. Remove 3 to sync.`)
    expect(container.textContent).toContain('Adds ' + over)
    expect(button('Sync to Octatrack')?.disabled).toBe(true)
    expect(container.textContent).not.toContain('Syncing stops playback')
    await act(async () => button('Edit Everything')!.click())
    expect(onEdit).toHaveBeenCalled()
    expect(prepareUpdate).not.toHaveBeenCalled()
    await act(() => root.unmount())
    root = createRoot(container)
    const trimmed = newConfiguration('Everything', ids.slice(0, SET_MODULE_LIMIT))
    const second = await open(trimmed)
    expect(container.textContent).not.toContain('is the limit for now')
    expect(button('Sync to Octatrack')?.disabled).toBe(false)
    await act(async () => button('Sync to Octatrack')!.click())
    expect(second.prepareUpdate).toHaveBeenCalledWith(trimmed)
  })

  it('says why the modules a unit held past the limit before a base update can’t all be put back', async () => {
    review.mockImplementation(target => ({ changes: { ...noChanges, add: target.moduleIds }, updates: [], needsSync: true, problem: undefined }))
    const { onEdit } = await open(newConfiguration('From my Octatrack', ids.slice(0, over)), emptySession, vi.fn(), true)
    expect(container.querySelector('.load-blocked[role="alert"] p')?.textContent).toBe(`Your Octatrack had ${over} modules before the update; ${SET_MODULE_LIMIT} is the limit for now. Choose which to put back.`)
    expect(button('Sync to Octatrack')?.disabled).toBe(true)
    await act(async () => button('Edit From my Octatrack')!.click())
    expect(onEdit).toHaveBeenCalled()
  })

  it('still syncs a smaller set to a unit that holds more than the limit, removing the rest', async () => {
    review.mockReturnValue({ changes: { ...noChanges, remove: ids.slice(5, over) }, updates: [], needsSync: true, problem: undefined })
    const smaller = newConfiguration('Smaller', ids.slice(0, 5)), { prepareUpdate } = await open(smaller)
    expect(container.textContent).toContain('Removes ' + (over - 5))
    expect(container.textContent).not.toContain('is the limit for now')
    await act(async () => button('Sync to Octatrack')!.click())
    expect(prepareUpdate).toHaveBeenCalledWith(smaller)
  })

  it('says nothing about the limit when the unit already has exactly that set', async () => {
    review.mockReturnValue({ changes: noChanges, updates: [], needsSync: false, problem: undefined })
    await open(newConfiguration('Everything', ids.slice(0, over)))
    expect(container.textContent).toContain('Your Octatrack already has exactly these modules.')
    expect(container.textContent).not.toContain('is the limit for now')
  })
})

describe('a beta module in a saved set', () => {
  const chorus = newConfiguration('Chorus', ['airwindows-chorus'])
  beforeEach(() => review.mockReturnValue({ changes: { ...noChanges, add: ['airwindows-chorus'] }, updates: [], needsSync: true, problem: undefined }))
  it('is paused for a member who is not a beta tester', () => asBeta(async () => {
    await open(chorus)
    expect(container.textContent).toMatch(/Air Chorus is paused for now/)
    expect(button('Sync to Octatrack')?.disabled).toBe(true)
  }))
  it('syncs for a beta tester', () => asBeta(async () => {
    await open(chorus, tester)
    expect(container.textContent).not.toMatch(/paused for now/)
    expect(button('Sync to Octatrack')?.disabled).toBe(false)
  }))
})

describe('a sync that removes or updates modules', () => {
  it('offers the USB picker only when the automatic audio reconnect needs help', async () => {
    const set = newConfiguration('Drums', [USB_AUDIO_MODULE])
    const connect = vi.fn()
    let state: LinkState = { ...link.getState(), status: 'finishing', reconnecting: true }
    Object.assign(link, { getState: () => state, connect })
    review.mockReturnValue({ changes: noChanges, updates: [], needsSync: true, problem: undefined })
    await open(set)
    expect(button('Select Octatrack')).toBeUndefined()
    state = { ...state, offerPairing: true }
    await open(set)
    await act(() => button('Select Octatrack')!.click())
    expect(connect).toHaveBeenCalledOnce()
    expect(link.installModules).not.toHaveBeenCalled()
  })
  it('distinguishes a routing change from a new version while retaining the reconnect warning', async () => {
    review.mockReturnValue({ changes: noChanges, updates: [USB_AUDIO_MODULE], needsSync: true, problem: undefined })
    await open(newConfiguration('Outputs', [USB_AUDIO_MODULE]), emptySession, vi.fn(), false, [], {
      moduleIds: [USB_AUDIO_MODULE], removedStockFx: [], usbAudioLayout: 'configurable',
    })
    expect(container.querySelector('.load-summary')?.textContent).toBe('Adds 0 · Removes 0 · Changes USB Audio routing')
    expect(container.querySelector('.load-change')?.textContent).toContain('Routing')
    expect(container.textContent).toContain('reconnects on USB')
    expect(container.querySelector('.load-unchanged, .load-change.is-update')).toBeNull()
  })
  it('explains a refresh without claiming an update or counting the module as unchanged', async () => {
    review.mockReturnValue({ changes: noChanges, updates: [], refreshes: ['everb'], needsSync: true, problem: undefined })
    await open(newConfiguration('Same', ['everb']), emptySession, vi.fn(), false, [], { moduleIds: ['everb'], refresh: ['everb'], removedStockFx: [] })
    expect(container.querySelector('.load-summary')?.textContent).toBe('Adds 0 · Removes 0 · Refreshes 1')
    expect(container.querySelector('.load-change.is-refresh')?.textContent).toContain('E-VerbRefreshes')
    expect(container.textContent).toContain('reinstalls the current versions')
    expect(container.querySelector('.load-unchanged, .load-change.is-update')).toBeNull()
    expect(button('Sync to Octatrack')?.disabled).toBe(false)
  })
  it('says before the sync that a track must not use one it removes, the most common refusal', async () => {
    review.mockReturnValue({ changes: { ...noChanges, remove: ['tapeecho'] }, updates: ['everb'], needsSync: true, problem: undefined })
    await open(newConfiguration('Less', ['everb']))
    const hint = container.querySelector('.load-in-use')?.textContent ?? ''
    expect(hint).toContain('Before you sync: a track can’t keep a module that leaves.')
    expect(hint).toMatch(/Tape ?Echo/i); expect(hint).not.toMatch(/E-?Verb/i) // an update keeps its tracks (base 0.8.7)
    expect(hint).toContain('check the bank’s other Parts too')
  })
  it('says nothing of tracks when the sync only updates', async () => {
    review.mockReturnValue({ changes: noChanges, updates: ['everb'], needsSync: true, problem: undefined })
    await open(newConfiguration('Same', ['everb']))
    expect(container.querySelector('.load-in-use')).toBeNull()
  })
  it('names the modules installed from a computer that the sync removes, by the name the unit gives them (#2850)', async () => {
    review.mockReturnValue({ changes: { ...noChanges, remove: ['tapeecho', '1a2b3c4d'] }, updates: [], needsSync: true, problem: undefined })
    await open(newConfiguration('Mine', ['everb']), emptySession, vi.fn(), false, [], { moduleIds: ['everb', 'tapeecho', '1a2b3c4d'], removedStockFx: [], localNames: { '1a2b3c4d': 'Play Start' } })
    const note = container.querySelector('.load-local')?.textContent ?? ''
    expect(note).toContain('This sync removes Play Start, installed from a computer.')
    expect(note).toContain('Install it again from that computer after the sync.')
    expect(note).not.toMatch(/Tape ?Echo/i)
    expect(container.querySelector('.load-changes')?.textContent).toContain('Play StartNot on the site: installed from a computer.')
    expect(container.textContent).not.toContain('1a2b3c4d')
  })
  it('says nothing of local modules when every removed one is on the site', async () => {
    review.mockReturnValue({ changes: { ...noChanges, remove: ['tapeecho'] }, updates: [], needsSync: true, problem: undefined })
    await open(newConfiguration('Less', ['everb']))
    expect(container.querySelector('.load-local')).toBeNull()
  })
  it('says nothing of tracks when the sync only adds', async () => {
    review.mockReturnValue({ changes: { ...noChanges, add: ['everb'] }, updates: [], needsSync: true, problem: undefined })
    await open(newConfiguration('More', ['everb']))
    expect(container.querySelector('.load-in-use')).toBeNull()
  })
  it('never counts the last successful sync while waiting for a fresh save confirmation', async () => {
    review.mockReturnValue({ changes: { ...noChanges, add: [ids[0]] }, updates: [], needsSync: true, problem: undefined })
    const previous: LinkState = { ...link.getState(), notice: { tone: 'success', text: 'Previous sync succeeded.' } }
    vi.spyOn(link, 'getState').mockReturnValue(previous)
    let finish!: () => void
    const pending = new Promise<void>(resolve => { finish = resolve })
    vi.mocked(link.installModules).mockReturnValueOnce(pending)
    await open(newConfiguration('New set', [ids[0]]))
    await act(async () => button('Sync to Octatrack')!.click())
    expect(container.textContent).not.toContain('Previous sync succeeded.')
    expect(button('Done')).toBeUndefined()
    await act(async () => finish())
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Couldn’t confirm the save')
    expect(container.querySelector('.success-note')).toBeNull()
  })
  it('goes back to the review after a failed sync, so it can be tried again without closing', async () => {
    review.mockReturnValue({ changes: { ...noChanges, remove: ['tapeecho'] }, updates: [], needsSync: true, problem: undefined })
    vi.mocked(link.installModules).mockRejectedValueOnce(new Error('refused'))
    const { prepareUpdate } = await open(newConfiguration('Less', []))
    await act(async () => button('Sync to Octatrack')!.click())
    await vi.waitFor(() => expect(container.textContent).toContain('This module set couldn’t be synced.'))
    expect(button('Report a problem')).toBeDefined()
    await act(async () => button('Try again')!.click())
    expect(container.textContent).not.toContain('couldn’t be synced')
    expect(button('Sync to Octatrack')?.disabled).toBe(false)
    await act(async () => button('Sync to Octatrack')!.click())
    expect(prepareUpdate).toHaveBeenCalledTimes(2); expect(link.installModules).toHaveBeenCalledTimes(2)
  })
})

describe('after a sync with a Studio module', () => {
  it('keeps the warning after unplugging a confirmed sync until the player acknowledges it', async () => {
    const flagged = ids.find(id => moduleCaution(id))!
    const set = newConfiguration('After sync', [flagged])
    review.mockReturnValue({ changes: { ...noChanges, add: [flagged] }, updates: [], needsSync: true, problem: undefined })
    let update!: () => void
    vi.spyOn(link, 'subscribe').mockImplementation(listener => { update = listener; return () => {} })
    await open(set)
    await act(async () => button('Sync to Octatrack')!.click())
    vi.spyOn(link, 'getState').mockReturnValue({ status: 'idle' })
    await act(async () => update())
    expect(container.querySelector('#load-cpu-advice')?.textContent).toContain('PROJECT › MODWERK › MODULES')
    expect(button('I understand')).toBeDefined()
  })

  it('warns about a machine already installed when adding USB Audio and requires acknowledgement after saving', async () => {
    const flagged = ids.find(id => moduleCaution(id))!
    const name = MODULES.find(module => module.id === flagged)!.name
    review.mockReturnValue({ changes: { ...noChanges, add: [USB_AUDIO_MODULE] }, updates: [], needsSync: true, problem: undefined })
    const { onEdit } = await open(newConfiguration('Recording', [flagged, USB_AUDIO_MODULE]), tester, vi.fn(), false, [], { ...inventory, moduleIds: [flagged] })
    const before = container.querySelector('.set-cpu')!
    expect(before.textContent).toContain(name)
    expect(before.textContent).toContain('may not run together')
    expect(before.textContent).toContain('USB Audio')
    expect(before.querySelector('.module-cpu')?.textContent).toMatch(/^(High|Heavy) CPU$/)
    await act(async () => button('Edit set')!.click())
    expect(onEdit).toHaveBeenCalledOnce()
    expect(link.installModules).not.toHaveBeenCalled()
    await act(async () => button('Sync anyway')!.click())
    const dialog = container.querySelector('dialog')!
    expect(document.activeElement).toBe(dialog.querySelector('h2'))
    expect(document.activeElement?.getAttribute('aria-describedby')).toBe('load-cpu-advice')
    expect(dialog.querySelector('#load-cpu-advice')?.textContent).toContain('Close the audio stream in your DAW')
    expect(dialog.querySelector('.base-install-close')).toBeNull()
    expect(dialog.dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(false)
    expect(button('Done')).toBeUndefined()
    expect(button('I understand')?.disabled).toBe(false)
  })

  it('keeps failure recovery available without a success acknowledgement', async () => {
    const flagged = ids.find(id => moduleCaution(id))!
    review.mockReturnValue({ changes: { ...noChanges, add: [flagged] }, updates: [], needsSync: true, problem: undefined })
    vi.mocked(link.installModules).mockRejectedValueOnce(new Error('refused'))
    await open(newConfiguration('Heavy', [flagged]))
    await act(async () => button('Sync to Octatrack')!.click())
    expect(button('Try again')).toBeDefined()
    expect(button('I understand')).toBeUndefined()
    expect(container.querySelector('.set-cpu')).toBeNull()
  })

  it('says the flagged modules are for the studio, not for live', async () => {
    const flagged = ids.find(id => moduleCaution(id))!, light = ids.find(id => !moduleCaution(id))!
    review.mockImplementation(target => ({ changes: { ...noChanges, add: target.moduleIds }, updates: [], needsSync: true, problem: undefined }))
    await open(newConfiguration('Live', [flagged, light]))
    expect(container.textContent).not.toContain('Studio only')
    await act(async () => button('Sync to Octatrack')!.click())
    const note = container.querySelector('.module-caution[role="note"]')!
    expect(note.querySelector('strong')?.textContent).toBe('Studio only, not for live')
    expect([...note.querySelectorAll('li')].map(item => item.firstChild?.textContent)).toEqual([MODULES.find(module => module.id === flagged)!.name])
    expect(note.querySelector('p')?.textContent).toBe('It puts a heavy load on the Octatrack and can drop out or crackle when a pattern gets busy. Before you play live, switch it off on the Octatrack in PROJECT › MODWERK › MODULES, or sync a set without it.')
    expect(container.querySelector('.success-note')).toBeNull()
    await act(() => root.unmount()); root = createRoot(container)
    await open(newConfiguration('Light', [light]))
    await act(async () => button('Sync to Octatrack')!.click())
    expect(container.querySelector('.success-note')?.textContent).toBe('Done.')
    expect(container.textContent).not.toContain('Studio only')
    await act(() => root.unmount()); root = createRoot(container)
    await open(newConfiguration('Streaming', [light, USB_AUDIO_MODULE]), tester)
    await act(async () => button('Sync to Octatrack')!.click())
    expect([...container.querySelectorAll('.module-caution li')].map(item => item.textContent)).toEqual([MODULES.find(module => module.id === USB_AUDIO_MODULE)!.name])
  })
})
