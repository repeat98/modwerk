import { useEffect, useMemo, useRef, useState } from 'react'
import { openDeviceDatabase, deviceStore } from '../storage/device'
import { createObservedDigiFirmwareClient } from './firmware-client'
import { createDigiFirmwareSession, type DigiFirmwareView } from '../engine/elektron/firmware-session'
import type { DigiMachine } from '../engine/elektron/firmware'
import { LINK_DEVICES } from '../engine/elektron/elemod'
import type { HostedBase } from '../../server/base-images'

type Reader = { machine: DigiMachine; enabled: boolean }
type Hosted = { reader: Reader; entries: (HostedBase & { os: string })[]; os?: string; loading?: boolean; error?: string }

/** Every machine restores only its own file and verifies every stored byte again. Without one, Modwerk's copy of the
 * newest supported OS (docs/HOSTED_BASES.md) stands in, so nobody has to find the file. */
export function useDigiFirmware(machine: DigiMachine, enabled = true) {
  const session = useRef<ReturnType<typeof createDigiFirmwareSession> | null>(null)
  // A return to the same instrument still needs a fresh read of its saved file.
  const [attempt, setAttempt] = useState(0)
  const reader = useMemo(() => ({ machine, enabled, attempt }), [machine, enabled, attempt])
  const download = useRef<AbortController | null>(null)
  const [result, setResult] = useState<{ reader: Reader; view: DigiFirmwareView }>()
  const [hosted, setHosted] = useState<Hosted>({ reader, entries: [] })
  // The one hosted release this page tried last, so a failed download is not retried in a loop.
  const tried = useRef('')
  useEffect(() => {
    if (!enabled) return
    const current = createDigiFirmwareSession(machine, createObservedDigiFirmwareClient(), async () => {
      const database = await openDeviceDatabase()
      return { ...deviceStore(database), close: () => database.close() }
    }, view => setResult({ reader, view }))
    session.current = current
    return () => {
      download.current?.abort()
      current.dispose()
      if (session.current === current) session.current = null
    }
  }, [machine, enabled, reader])
  useEffect(() => {
    if (!enabled) return
    let live = true
    tried.current = ''
    const releases = LINK_DEVICES.find(device => device.machine === machine)?.releases.map(release => ({ version: release.version, sha256: release.syxSha256 })) ?? []
    void import('../config/hosted-bases').then(({ hostedBases, hostedStockEntries }) => hostedBases().then(images => { if (live) setHosted({ reader, entries: hostedStockEntries(images, machine, releases) }) }))
    return () => { live = false }
  }, [machine, enabled, reader])
  const view: DigiFirmwareView = !enabled ? { state: 'empty' } : result?.reader === reader ? result.view : { state: 'restoring' }
  const offer: Hosted = hosted.reader === reader ? hosted : { reader, entries: [] }
  const wanted = offer.entries.find(entry => entry.os === offer.os) ?? offer.entries[0]
  async function take(entry: HostedBase & { os: string }) {
    const current = session.current
    if (!current) return
    download.current?.abort()
    const request = new AbortController()
    download.current = request
    tried.current = machine + ':' + entry.os
    setHosted(state => ({ ...state, os: entry.os, loading: true, error: undefined }))
    try {
      const { hostedStockFile } = await import('../config/hosted-bases')
      if (request.signal.aborted) return
      const file = await hostedStockFile(entry, request.signal)
      if (request.signal.aborted) return
      await current.takeHosted(file)
      if (!request.signal.aborted) setHosted(state => ({ ...state, loading: false }))
    } catch (error) {
      if (!request.signal.aborted) setHosted(state => ({ ...state, loading: false, error: error instanceof Error ? error.message : 'Modwerk’s copy did not download.' }))
    }
  }
  function stopDownload() {
    download.current?.abort()
    setHosted(state => ({ ...state, loading: false, error: undefined }))
  }
  // Nothing saved on this device: take Modwerk's copy of the newest release, once.
  useEffect(() => {
    if (enabled && view.state === 'empty' && !view.retrySaved && wanted && tried.current !== machine + ':' + wanted.os) void take(wanted)
  })
  return {
    ...view,
    ...view.retrySaved ? { retryVerification: () => { stopDownload(); setAttempt(value => value + 1) } } : {},
    hostedReleases: offer.entries.map(entry => entry.os),
    hostedLoading: !!offer.loading,
    hostedError: offer.error,
    inspect: (file: File) => { stopDownload(); return session.current?.inspect(file) },
    remove: () => { stopDownload(); tried.current = ''; return session.current?.remove() },
    /** Switches Modwerk's copy to another supported release. */
    chooseHosted: (os: string) => { const entry = offer.entries.find(item => item.os === os); if (entry) void take(entry) },
  }
}
