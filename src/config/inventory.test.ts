import { afterEach, describe, expect, it, vi } from 'vitest'
import { availableToPutBack, changeCount, inventoryChanges, lastInventory, listboxMove, loadStep, missingFromProject, modulesToPutBack, rememberInventory, sameModules, SAVED_BY_ANOTHER_BASE, staysOff, unitState } from './inventory'
import { isModuleAvailable } from '../catalog/availability'
import { USB_AUDIO_MODULE, usbAudioPreset } from './usb-audio'
import { newConfiguration } from './workspace'

describe('making the unit match a module set', () => {
  it('adds and removes modules and switches stock effects both ways', () => {
    const changes = inventoryChanges({ moduleIds: ['everb', 'poly8'], removedStockFx: ['DARK REV'] },
      { name: 'Set', moduleIds: ['everb', 'air-chorus'], removedStockFx: ['SPRING REV'] })
    expect(changes).toEqual({ add: ['air-chorus'], remove: ['poly8'], stockOff: ['SPRING REV'], stockOn: ['DARK REV'] })
    expect(changeCount(changes)).toBe(4)
  })
  it('finds nothing to do when the unit already matches', () => {
    expect(changeCount(inventoryChanges({ moduleIds: ['everb'], removedStockFx: [] }, { name: 'Set', moduleIds: ['everb'] }))).toBe(0)
  })
  it('tells what is on the unit apart from what is only in the set', () => {
    const unit = { moduleIds: ['everb', 'poly8'], removedStockFx: [] }, set = ['everb', 'tapeecho']
    expect(['everb', 'tapeecho', 'poly8', 'repitch'].map(id => unitState(id, set, unit))).toEqual(['on', 'load', 'leaving', undefined])
    expect(unitState('everb', set)).toBeUndefined()
  })
  it('leaves a module of the set that is switched off on the unit as it is, and removes one that is off and not in the set', () => {
    const unit = { moduleIds: ['everb'], removedStockFx: [], offIds: ['tapeecho', 'poly8'] }, set = ['everb', 'tapeecho', 'miniverb']
    expect(inventoryChanges(unit, { name: 'Set', moduleIds: set })).toMatchObject({ add: ['miniverb'], remove: ['poly8'] })
    expect(['everb', 'tapeecho', 'poly8', 'miniverb'].map(id => unitState(id, set, unit))).toEqual(['on', 'off', 'leaving', 'load'])
    expect(staysOff(set, unit)).toEqual(['tapeecho'])
    expect(staysOff(set, { moduleIds: ['tapeecho'], removedStockFx: [], offIds: ['tapeecho'] })).toEqual([]) // read a moment apart: it runs
    expect(staysOff(set)).toEqual([])
  })
})

describe('what a base update left to put back', () => {
  const seen = { base: 'old', at: '', removedStockFx: [], usbAudio: usbAudioPreset('computer'), usbAudioInstallPreset: 3 }
  const without = (...paused: string[]) => (id: string) => isModuleAvailable(id) && !paused.includes(id)
  it('leaves out a paused module and one the site does not list, also when they were switched off', () => {
    const last = { ...seen, moduleIds: ['everb', 'poly8', '0000002a', 'tapeecho', USB_AUDIO_MODULE], offIds: ['poly8', 'tapeecho'] }
    const left = availableToPutBack(last, without())!
    expect(left).toEqual({ ...last, moduleIds: ['everb', 'tapeecho', USB_AUDIO_MODULE], offIds: ['tapeecho'], leftOut: ['poly8', '0000002a'] })
    expect(newConfiguration('From my Octatrack', left.moduleIds, true, undefined, 'octatrack', left.usbAudio).moduleIds).toHaveLength(3)
  })
  it('drops the USB Audio setup with a paused USB Audio, which a set could not hold', () => {
    const left = availableToPutBack({ ...seen, moduleIds: ['everb', USB_AUDIO_MODULE] }, without(USB_AUDIO_MODULE))!
    expect(left).toMatchObject({ moduleIds: ['everb'], leftOut: [USB_AUDIO_MODULE], usbAudio: undefined, usbAudioInstallPreset: undefined })
    expect(newConfiguration('From my Octatrack', left.moduleIds, true, undefined, 'octatrack', left.usbAudio).moduleIds).toEqual(['everb'])
  })
  it('has nothing to put back when nothing else ran', () => {
    expect(availableToPutBack({ ...seen, moduleIds: ['poly8', '0000002a'] }, without())).toBeUndefined()
  })
})

describe('what the unit’s project names that it lacks', () => {
  it('finds catalogue modules by their module id, and keeps the names it cannot place', () => {
    const missing = [{ module: '873d83cc', name: 'E-Verb' }, { module: 'deadbeef', name: 'Foo' }] // 873d83cc: SHA-256("everb")
    expect(missingFromProject(missing, ['poly8', 'everb'])).toEqual({ ids: ['everb'], unknown: ['Foo'] })
    expect(missingFromProject([], ['everb'])).toEqual({ ids: [], unknown: [] })
  })
})

describe('the Octatrack hub', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('matches a module set to the unit by its modules, in any order', () => {
    expect(sameModules(['everb', 'poly8'], ['poly8', 'everb'])).toBe(true)
    expect(sameModules(['everb'], ['everb', 'poly8'])).toBe(false)
    expect(sameModules([], [])).toBe(true)
  })
  it('remembers the last read per base and shows the newest while the unit is away', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value) } })
    expect(lastInventory()).toBeUndefined()
    rememberInventory('aa', { moduleIds: ['everb'], removedStockFx: [] }, '2026-10-12T10:00:00.000Z')
    rememberInventory('bb', { moduleIds: ['poly8', 'tapeecho'], removedStockFx: [] }, '2026-10-12T11:00:00.000Z')
    expect(lastInventory()).toEqual({ base: 'bb', moduleIds: ['poly8', 'tapeecho'], removedStockFx: [], at: '2026-10-12T11:00:00.000Z' })
    rememberInventory('cc', { moduleIds: ['synth'], removedStockFx: [], runtimeGroups: [{ id: 'octatrack-machines', layout: 14 }] }, '2026-10-12T12:00:00.000Z')
    expect(lastInventory()?.runtimeGroups).toEqual([{ id: 'octatrack-machines', layout: 14 }])
    expect(lastInventory('aa')?.moduleIds).toEqual(['everb'])
    store.set('modwerk.octatrack.last-seen', '{"cc":{"moduleIds":"broken","at":"2027"}}')
    expect(lastInventory()).toBeUndefined() // a damaged record shows as never seen
  })
  it('puts back the modules last seen under another base when the card set was another base\'s', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value) } })
    rememberInventory('old', { moduleIds: ['everb', 'poly8'], removedStockFx: ['SPRING_REV'] }, '2026-10-20T10:00:00.000Z')
    rememberInventory('new', { moduleIds: [], removedStockFx: [] }, '2026-10-24T10:00:00.000Z') // the new base's first read
    const empty = { moduleIds: [], removedStockFx: [] }
    expect(modulesToPutBack('new', SAVED_BY_ANOTHER_BASE, empty)).toMatchObject({ base: 'old', moduleIds: ['everb', 'poly8'], removedStockFx: ['SPRING_REV'] })
    expect(modulesToPutBack('new', 2, empty)).toBeUndefined() // nothing saved: the unit was emptied on purpose or is new
    expect(modulesToPutBack('new', 1, empty)).toBeUndefined() // restored
    expect(modulesToPutBack('new', SAVED_BY_ANOTHER_BASE, { moduleIds: ['everb'], removedStockFx: [] })).toBeUndefined() // already synced again
    expect(modulesToPutBack('new', SAVED_BY_ANOTHER_BASE, undefined)).toBeUndefined() // not read yet
    rememberInventory('old', empty, '2026-10-21T10:00:00.000Z')
    expect(modulesToPutBack('new', SAVED_BY_ANOTHER_BASE, empty)).toBeUndefined() // the old base was empty too
    // Switched off on the old base: put back with the rest, and named, since they come back on.
    rememberInventory('old', { moduleIds: ['everb'], removedStockFx: [], offIds: ['tapeecho', 'everb'] }, '2026-10-22T10:00:00.000Z')
    expect(modulesToPutBack('new', SAVED_BY_ANOTHER_BASE, empty)).toMatchObject({ moduleIds: ['everb', 'tapeecho'], offIds: ['tapeecho'] })
    store.set('modwerk.octatrack.last-seen', '{"old":{"moduleIds":["everb"],"removedStockFx":[],"at":"2026-10-23T10:00:00.000Z","offIds":["poly8",3]}}')
    expect(lastInventory()?.offIds).toBeUndefined() // a damaged list, or ones not put back: none named
  })
  it('works without storage', () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } })
    expect(() => rememberInventory('aa', { moduleIds: [], removedStockFx: [] })).not.toThrow()
    expect(lastInventory()).toBeUndefined()
  })
  it('steps the guided load from review through saving to its result', () => {
    expect(loadStep('ready', false, false)).toBe('review')
    expect(loadStep('ready', true, true)).toBe('loading') // preparing the packages
    expect(loadStep('sending', true, false)).toBe('loading')
    expect(loadStep('finishing', true, false)).toBe('saving')
    expect(loadStep('ready', true, false)).toBe('done') // saved or failed: the link's notice says which
    expect(loadStep('idle', true, false)).toBe('done') // unplugged part way
  })
})

describe('the Octatrack page’s set list', () => {
  it('moves the set list selection with the arrow keys, Home and End, and stops at the ends', () => {
    expect(listboxMove('ArrowDown', 0, 3)).toBe(1)
    expect(listboxMove('ArrowDown', 2, 3)).toBe(2)
    expect(listboxMove('ArrowUp', 0, 3)).toBe(0)
    expect(listboxMove('ArrowUp', 2, 3)).toBe(1)
    expect(listboxMove('Home', 2, 3)).toBe(0)
    expect(listboxMove('End', 0, 3)).toBe(2)
    expect(listboxMove('Enter', 1, 3)).toBeUndefined()
    expect(listboxMove('ArrowDown', 0, 0)).toBeUndefined()
  })
})
