import { useEffect, useRef, useState } from 'react'
import { openDeviceDatabase, deviceStore } from '../storage/device'
import { createObservedDigiFirmwareClient } from './firmware-client'
import { createDigiFirmwareSession, type DigiFirmwareView } from '../engine/elektron/firmware-session'
import type { DigiMachine } from '../engine/elektron/firmware'
import { LINK_DEVICES } from '../engine/elektron/elemod'
import type { HostedBase } from '../../server/base-images'

type Hosted = { machine: DigiMachine; entries: (HostedBase & { os: string })[]; os?: string; loading?: boolean; error?: string }

/** Every machine restores only its own file and verifies every stored byte again. Without one, Modwerk's copy of the
 * newest supported OS (docs/HOSTED_BASES.md) stands in, so nobody has to find the file. */
export function useDigiFirmware(machine: DigiMachine, enabled = true) {
  const session = useRef<ReturnType<typeof createDigiFirmwareSession> | null>(null)
  const [result, setResult] = useState<{ machine: DigiMachine; view: DigiFirmwareView }>({ machine, view: { state: 'restoring' } })
  const [hosted, setHosted] = useState<Hosted>({ machine, entries: [] })
  // The one hosted release this page tried last, so a failed download is not retried in a loop.
  const tried = useRef('')
  useEffect(() => {
    if (!enabled) return
    const current = createDigiFirmwareSession(machine, createObservedDigiFirmwareClient(), async () => {
      const database = await openDeviceDatabase()
      return { ...deviceStore(database), close: () => database.close() }
    }, view => setResult({ machine, view }))
    session.current = current
    return () => { current.dispose(); if (session.current === current) session.current = null }
  }, [machine, enabled])
  useEffect(() => {
    if (!enabled) return
    let live = true
    tried.current = ''
    const releases = LINK_DEVICES.find(device => device.machine === machine)?.releases.map(release => ({ version: release.version, sha256: release.syxSha256 })) ?? []
    void import('../config/hosted-bases').then(({ hostedBases, hostedStockEntries }) => hostedBases().then(images => { if (live) setHosted({ machine, entries: hostedStockEntries(images, machine, releases) }) }))
    return () => { live = false }
  }, [machine, enabled])
  const view: DigiFirmwareView = !enabled ? { state: 'empty' } : result.machine === machine ? result.view : { state: 'restoring' }
  const offer = hosted.machine === machine ? hosted : { machine, entries: [] }
  const wanted = offer.entries.find(entry => entry.os === offer.os) ?? offer.entries[0]
  async function take(entry: HostedBase & { os: string }) {
    tried.current = machine + ':' + entry.os
    setHosted(state => ({ ...state, os: entry.os, loading: true, error: undefined }))
    try {
      const { hostedStockFile } = await import('../config/hosted-bases')
      const file = await hostedStockFile(entry)
      await session.current?.takeHosted(file)
      setHosted(state => state.machine === machine ? { ...state, loading: false } : state)
    } catch (error) {
      setHosted(state => state.machine === machine ? { ...state, loading: false, error: error instanceof Error ? error.message : 'Modwerk’s copy did not download.' } : state)
    }
  }
  // Nothing saved on this device: take Modwerk's copy of the newest release, once.
  useEffect(() => {
    if (enabled && view.state === 'empty' && wanted && tried.current !== machine + ':' + wanted.os) void take(wanted)
  })
  return {
    ...view,
    hostedReleases: offer.entries.map(entry => entry.os),
    hostedLoading: !!offer.loading,
    hostedError: offer.error,
    inspect: (file: File) => session.current?.inspect(file),
    remove: () => { tried.current = ''; return session.current?.remove() },
    /** Switches Modwerk's copy to another supported release. */
    chooseHosted: (os: string) => { const entry = offer.entries.find(item => item.os === os); if (entry) void take(entry) },
  }
}
