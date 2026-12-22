import { InvalidFirmware } from '../engine/firmware-errors'
import { normalizeRemovedStockFx } from '../catalog/stock-effects'
import { useCommunity } from '../community/context'
import { hasBetaAccess } from '../community/beta-access'
import { trackConfigurationStarted } from '../community/usage'
import { useCallback, useEffect, useRef, useState } from 'react'
import { afterDeleting, newConfiguration, cleanName, pinModuleVersions, configurationDevice, DEFAULT_DEVICE, removedSettings, startupSettings, storageSettings } from '../config/workspace'
import { DEVICES_BY_ID } from '../devices/registry'
import { isModuleAvailable } from '../catalog/availability'
import { canAdd } from '../catalog/set-limit'
import type { Configuration, StorageLock } from '../config/workspace'
import { deviceStore, openDeviceDatabase } from '../storage/device'
import type { DeviceStore } from '../storage/device'
import { createLazyFirmwareClient } from './firmware-client'
import type { FirmwareClient } from '../engine/client'
import type { FirmwareInspection } from '../engine/base'
import { comesWithBase, parseUsbAudioConfiguration, usbAudioForSelection, USB_AUDIO_MODULE, type UsbAudioConfiguration } from '../config/usb-audio'

const STORAGE_ATTEMPTS = 2, STORAGE_RETRY_MS = 300

/** A saved set this version cannot read. It stays on the device, so its name and the reason are all the page shows. */
export type UnreadableSet = { name: string; reason: string }
function describeUnreadable(error: unknown, record: unknown): UnreadableSet {
  const name = record && typeof record === 'object' && typeof (record as { name?: unknown }).name === 'string' ? (record as { name: string }).name.trim().slice(0, 80) : ''
  return { name, reason: error instanceof Error ? error.message : 'It could not be read.' }
}

export function useWorkspace({ restoreFirmware = true, widgetPreview = false } = {}) {
  const database = widgetPreview ? 'modwerk-widget-preview' : undefined
  const betaAccess = hasBetaAccess(useCommunity().session)
  const [configurations, setConfigurations] = useState<Configuration[]>([])
  const [activeId, setActiveId] = useState('')
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [storageError, setStorageError] = useState('')
  const [unreadable, setUnreadable] = useState<UnreadableSet[]>([])
  const [firmware, setFirmware] = useState<FirmwareInspection | null>(null)
  const [fileState, setFileState] = useState<'empty' | 'reading' | 'ready' | 'error'>('empty')
  const [fileError, setFileError] = useState('')
  const [retrySaved, setRetrySaved] = useState(false)
  const [firmwareSaved, setFirmwareSaved] = useState(false)
  const storeRef = useRef<DeviceStore | null>(null)
  const databaseRef = useRef<IDBDatabase | null>(null)
  const clientRef = useRef<FirmwareClient | null>(null)
  const generation = useRef(0)
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const alive = useRef(false)
  const active = configurations.find(item => item.id === activeId)
  const configsRef = useRef(configurations)
  const activeRef = useRef(activeId)

  function replaceConfigurations(items: Configuration[]) { configsRef.current = items; setConfigurations(items) }
  function changeActive(id: string) { activeRef.current = id; setActiveId(id) }

  const verifySaved = useCallback(async (restart: boolean) => {
    const store = storeRef.current, client = clientRef.current
    if (!store || !client) return
    const request = ++generation.current
    setFileState('reading'); setFileError(''); setRetrySaved(false); setFirmware(null); setFirmwareSaved(false)
    try {
      const stored = await store.readFirmware()
      if (request !== generation.current) return
      if (!stored) { setFileState('empty'); return }
      if (!(stored.blob instanceof Blob) || typeof stored.name !== 'string') throw new InvalidFirmware()
      // A stopped worker cannot answer a second message. Start a fresh one on retry.
      if (restart) await client.clear()
      if (request !== generation.current) return
      const verified = await client.inspect(new File([stored.blob], stored.name))
      if (request !== generation.current) return
      setFirmware(verified); setFirmwareSaved(true); setFileState('ready')
    } catch (error) {
      if (request !== generation.current) return
      setFileState('error')
      if (error instanceof InvalidFirmware) {
        setFileError('The saved file does not match the original OS 1.40C. Choose the original file again.')
        await store.forgetFirmware().catch(() => {})
      } else {
        setRetrySaved(true)
        setFileError('Your saved OS could not be checked. Retry verification or reload the page.')
      }
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const requestGeneration = generation
    alive.current = true
    const client = createLazyFirmwareClient()
    clientRef.current = client
    async function load() {
      const db = await openDeviceDatabase(database)
      if (cancelled) { db.close(); return null }
      databaseRef.current = db
      const store = deviceStore(db), skipped: UnreadableSet[] = []
      let items = await store.listConfigurations((error, record) => skipped.push(describeUnreadable(error, record)))
      if (import.meta.env.DEV && widgetPreview && !items.length) {
        items = (await import('../dev/widget-preview')).sampleSets()
        for (const item of items) await store.saveConfiguration(item)
      }
      if (!items.length) { const item = newConfiguration('My first configuration'); await store.saveConfiguration(item); items = [item] }
      return { store, items, skipped, rememberedId: await store.activeConfiguration() }
    }
    void (async () => {
      try {
        let opened: Awaited<ReturnType<typeof load>> = null
        // Safari can drop a home-screen app's storage connection as it resumes; a fresh connection usually works.
        for (let attempt = 1; ; attempt++) {
          try { opened = await load(); break } catch (error) {
            databaseRef.current?.close(); databaseRef.current = null
            if (attempt === STORAGE_ATTEMPTS || cancelled) throw error
            await new Promise(resolve => setTimeout(resolve, STORAGE_RETRY_MS))
          }
        }
        if (!opened || cancelled) return
        const { store, items, skipped, rememberedId } = opened
        storeRef.current = store
        setUnreadable(skipped)
        replaceConfigurations(items)
        changeActive(items.some(item => item.id === rememberedId) ? rememberedId! : items[0].id)
        // Opening sets never depends on the worker. A paused installer leaves the saved file untouched.
        if (restoreFirmware) { setReady(true); await verifySaved(false) }
      } catch (error) {
        if (!cancelled) {
          setStorageError('Your saved sets could not be loaded from this device, so changes are not saved. Reload the page to try again. ' + (error instanceof Error ? error.message : ''))
          const fallback = newConfiguration('Unsaved configuration')
          replaceConfigurations([fallback]); changeActive(fallback.id)
        }
      } finally { if (!cancelled) setReady(true) }
    })()
    return () => { cancelled = true; alive.current = false; ++requestGeneration.current; client.dispose(); clientRef.current = null; storeRef.current = null; databaseRef.current?.close(); databaseRef.current = null }
  }, [restoreFirmware, verifySaved, database, widgetPreview])

  function persist(operation: (store: DeviceStore) => Promise<void>) {
    setSaving(true)
    saveQueue.current = saveQueue.current.catch(() => {}).then(async () => {
      // Without a store the sets were never loaded: saving the placeholder set would add it beside them.
      if (!storeRef.current) throw new Error('Browser storage is unavailable.')
      try { await operation(storeRef.current) } catch (error) {
        // A connection Safari dropped while the app was suspended stays dead; one fresh connection retries the save.
        if (!alive.current) throw error
        const db = await openDeviceDatabase(database).catch(() => { throw error })
        if (!alive.current) { db.close(); throw error }
        databaseRef.current?.close(); databaseRef.current = db
        storeRef.current = deviceStore(db)
        await operation(storeRef.current)
      }
    }).catch(error => { if (alive.current) setStorageError('Not saved on this device. ' + (error instanceof Error ? error.message : 'Try exporting your configuration.')) })
    const latest = saveQueue.current
    void latest.finally(() => { if (alive.current && saveQueue.current === latest) setSaving(false) })
  }
  function selectConfiguration(id: string) {
    if (!configsRef.current.some(item => item.id === id)) return
    changeActive(id)
    persist(store => store.setActiveConfiguration(id))
  }
  function createConfiguration(name: string, copy = false, device = DEFAULT_DEVICE) {
    const original = configsRef.current.find(item => item.id === activeRef.current)
    const source = copy && original && configurationDevice(original) === device ? original : undefined
    const item = { ...newConfiguration(name, source?.moduleIds, source?.keepStockFx2 ?? true, source?.moduleVersions, device, source?.usbAudio), ...removedSettings(device, source?.removedStockFx), ...startupSettings(device, source?.classicStartup), ...storageSettings(source?.storageLock) }
    replaceConfigurations([...configsRef.current, item]); changeActive(item.id)
    persist(store => store.saveConfiguration(item, { makeActive: true }))
    if(item.moduleIds.length)trackConfigurationStarted(item.id)
    return item
  }
  function importConfiguration(name: string, ids: string[], keepStockFx2 = true, moduleVersions?: Record<string,string>, device = DEFAULT_DEVICE, usbAudio?: UsbAudioConfiguration, removedStockFx?: string[], classicStartup?: boolean, storageLock?: StorageLock) {
    const item = { ...newConfiguration(name, ids, keepStockFx2, moduleVersions, device, usbAudio), ...removedSettings(device, removedStockFx), ...startupSettings(device, classicStartup), ...storageSettings(storageLock) }
    replaceConfigurations([...configsRef.current,item]);changeActive(item.id)
    if(item.moduleIds.length)trackConfigurationStarted(item.id)
    persist(store => store.saveConfiguration(item, { makeActive: true }))
    return item.id
  }
  function updateActive(update: Partial<Pick<Configuration, 'name' | 'moduleIds' | 'moduleVersions' | 'keepStockFx2' | 'usbAudio' | 'removedStockFx' | 'classicStartup'>>) {
    const current = configsRef.current.find(item => item.id === activeRef.current)
    if (!current) return
    const updated = { ...current, ...update, updatedAt: new Date().toISOString() }
    replaceConfigurations(configsRef.current.map(item => item.id === updated.id ? updated : item))
    persist(store => store.saveConfiguration(updated))
  }
  // A build's lockfile belongs to the configuration it was built from, which need not be the active one by the time it returns.
  // It is build output, not an edit, so updatedAt stays.
  function saveStorageLock(id: string, storageLock: StorageLock) {
    const current = configsRef.current.find(item => item.id === id)
    if (!current) return
    const updated = { ...current, storageLock }
    replaceConfigurations(configsRef.current.map(item => item.id === id ? updated : item))
    persist(store => store.saveConfiguration(updated))
  }
  function renameConfiguration(name: string) { updateActive({ name: cleanName(name) }) }
  // Adding a module edits the machine's active configuration, creating the machine's first one when needed.
  function configurationFor(device: string) {
    const active = configsRef.current.find(item => item.id === activeRef.current)
    if (active && configurationDevice(active) === device) return active
    const latest = configsRef.current.filter(item => configurationDevice(item) === device).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
    if (latest) { selectConfiguration(latest.id); return latest }
    return createConfiguration('My ' + (DEVICES_BY_ID[device]?.name ?? 'first') + ' configuration', false, device)
  }
  function toggleModule(id: string, device = DEFAULT_DEVICE) {
    const current = configurationFor(device)
    // Built-in audio needs its layout selection before it can be added.
    if (device === DEFAULT_DEVICE && comesWithBase(id) && !current.moduleIds.includes(id)) return
    if (!current.moduleIds.includes(id) && device === DEFAULT_DEVICE && !isModuleAvailable(id, betaAccess)) return
    // A full Octatrack set takes no further module (set-limit.ts); the library shows why before anyone gets here.
    if (!canAdd(current.moduleIds, id, configurationDevice(current))) return
    const moduleIds = current.moduleIds.includes(id) ? current.moduleIds.filter(value => value !== id) : [...current.moduleIds, id]
    const moduleVersions = Object.fromEntries(moduleIds.map(selected=>[selected,current.moduleVersions[selected]??pinModuleVersions([selected],device)[selected]]))
    updateActive({ moduleIds, moduleVersions, usbAudio: usbAudioForSelection(moduleIds, current) })
    if(!current.moduleIds.length&&moduleIds.length)trackConfigurationStarted(current.id)
  }
  /** Adds every one of `ids` to the active set at once, as an import takes a set: one over the limit (set-limit.ts)
   * still holds them all, and says why it can't be synced or built until trimmed. As toggleModule, it leaves out a
   * module that isn't available here (paused, or beta without beta access) and USB Audio, which comes with its setup. */
  function addModules(ids: readonly string[], device = DEFAULT_DEVICE) {
    const current = configurationFor(device)
    const adding = device === DEFAULT_DEVICE ? ids.filter(id => id !== USB_AUDIO_MODULE && isModuleAvailable(id, betaAccess)) : ids
    const moduleIds = [...new Set([...current.moduleIds, ...adding])]
    if (moduleIds.length === current.moduleIds.length) return
    const moduleVersions = Object.fromEntries(moduleIds.map(selected=>[selected,current.moduleVersions[selected]??pinModuleVersions([selected],device)[selected]]))
    updateActive({ moduleIds, moduleVersions })
    if(!current.moduleIds.length)trackConfigurationStarted(current.id)
  }
  function configureUsbAudio(usbAudio: UsbAudioConfiguration | undefined) {
    const current = configurationFor(DEFAULT_DEVICE)
    if (!canAdd(current.moduleIds, USB_AUDIO_MODULE, DEFAULT_DEVICE)) return
    const moduleIds = current.moduleIds.includes(USB_AUDIO_MODULE) ? current.moduleIds : [...current.moduleIds, USB_AUDIO_MODULE]
    updateActive({ moduleIds, moduleVersions: { ...current.moduleVersions, ...pinModuleVersions([USB_AUDIO_MODULE]) }, usbAudio: usbAudio ? parseUsbAudioConfiguration(usbAudio) : undefined })
    if (!current.moduleIds.length) trackConfigurationStarted(current.id)
  }
  function deleteConfiguration() {
    const deleting = activeRef.current
    const { remaining, next, created } = afterDeleting(configsRef.current, deleting)
    replaceConfigurations(remaining); changeActive(next.id)
    persist(store => store.deleteConfiguration(deleting, created ? next : next.id))
  }
  /** `save: false` reads Modwerk's copy of the OS file (docs/HOSTED_BASES.md): checked the same, never stored. */
  async function readFile(file: File, { save = true }: { save?: boolean } = {}) {
    const request = ++generation.current
    setRetrySaved(false); setFileState('reading'); setFirmware(null); setFirmwareSaved(false); setFileError('')
    try {
      const client = clientRef.current
      if (!client) throw new Error('The firmware reader is not ready.')
      await client.clear()
      if (request !== generation.current) return
      // Replace the previous saved copy only after verification succeeds.
      const inspection = await client.inspect(file)
      if (request !== generation.current) return
      setFirmware(inspection); setFileState('ready')
      if (save) persist(async store => {
        await store.saveFirmware(file)
        if (alive.current && request === generation.current) setFirmwareSaved(true)
      })
    } catch (error) {
      if (request !== generation.current) return
      if (save && error instanceof InvalidFirmware) persist(store => store.forgetFirmware())
      else if (save && (firmwareSaved || retrySaved)) setRetrySaved(true)
      setFileState('error'); setFileError(error instanceof Error ? error.message : 'Unable to read this file.')
    }
  }
  function clearFile() {
    ++generation.current
    setRetrySaved(false); setFirmware(null); setFirmwareSaved(false); setFileState('empty'); setFileError('')
    persist(store => store.forgetFirmware())
    void clientRef.current?.clear().catch(() => setFileError('The firmware reader stopped. Reload the page.'))
  }
  return { firmwareClient: clientRef, setKeepStockFx2: (keepStockFx2: boolean) => updateActive({ keepStockFx2 }), setClassicStartup: (classicStartup: boolean) => updateActive({ classicStartup }), setRemovedStockFx: (keys: string[]) => updateActive({ removedStockFx: normalizeRemovedStockFx(keys) }), configureUsbAudio, importConfiguration, saveStorageLock, configurations, active, ready, saving, storageError, unreadable, selectConfiguration, createConfiguration, renameConfiguration, deleteConfiguration, toggleModule, addModules, firmware, fileState, fileError, setFileError, firmwareSaved, retrySaved: retrySaved ? () => verifySaved(true) : undefined, readFile, clearFile }
}
