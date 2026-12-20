import { useHiatus } from './hiatus-context'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { DeviceImage } from '../devices/DeviceImage'
import { DT2_UNIT_ROUTE, MC_UNIT_ROUTE, RYTM_UNIT_ROUTE, deviceHref, type DeviceProfile } from '../devices/registry'
import { findUnit, type MidiAccessLike } from '../engine/elektron/os-upgrade-midi'
import { readMcLoad, readMcLog, readMcStatus, type McLoad, type McModules } from '../engine/elektron/mc-link'
import { RYTM_PORT, readRytmLoad, readRytmLog, readRytmStatus } from '../engine/elektron/rytm-link'
import { DT2_PORT, readDt2Log, readDt2Status } from '../engine/elektron/dt2-link'
import type { DeviceLog } from '../engine/elekloader/device-log'
import { deviceLogWanted, diagnosticPreference, reportDeviceLog, subscribeDiagnosticPreference } from '../community/octatrack-diagnostics'
import { browserRequestsPrivacy } from '../community/usage'
import type { DiagnosticLogMachine } from '../community/octatrack-diagnostics-contract'
import { browserMidi } from '../engine/elektron/usb-upgrade'
import { useMobileWorkspace } from '../hooks/useMobileWorkspace'
import { Icon } from './Icon'
import { LoadChart, Meter } from './OctatrackLoad'
import { LoadWidget } from './LoadWidget'
import './octatrack-link.css'
import './octatrack-load.css'

/** What the page reads, the same for every machine on the Modwerk SysEx link: the identity (the set identity and the
 * RAM boot in every base; the Rytm also names its label and whether the base is a release one), the live modules and
 * the load. */
export type UnitStatus = {
  identity: { linkVersion: number; set: { crc: number; bytes: number } | null; ramBoot: { status: string }; label?: string; release?: boolean }
  modules: McModules | null; load: McLoad | null
}
/** A machine the page reads over its link: the model name its USB MIDI port carries, its reader, its route, and how
 * its audio note reads. */
export type UnitKind = { port: string; route: string; read: (access: MidiAccessLike) => Promise<UnitStatus | null>; audio: string
  /** The unit's own log, shared with the member's diagnostics (octatrack-diagnostics.ts reportDeviceLog). */
  log?: { machine: DiagnosticLogMachine; read: (access: MidiAccessLike, stop: () => boolean) => Promise<{ log: DeviceLog | undefined } | 'unsupported' | null> } }
export const MC_UNIT: UnitKind = { port: 'Model:Cycles', route: MC_UNIT_ROUTE, read: access => readMcStatus(access), audio: 'the six tracks’ sound takes',
  log: { machine: 'model-cycles', read: (access, stop) => readMcLog(access, 2000, stop) } }
export const RYTM_UNIT: UnitKind = { port: RYTM_PORT, route: RYTM_UNIT_ROUTE, read: access => readRytmStatus(access), audio: 'the voices, the sample playback and the FX take',
  log: { machine: 'analog-rytm-mkii', read: (access, stop) => readRytmLog(access, 2000, stop) } }
export const DT2_UNIT: UnitKind = { port: DT2_PORT, route: DT2_UNIT_ROUTE, read: access => readDt2Status(access), audio: 'the sixteen tracks’ sound and the FX take',
  log: { machine: 'digitakt-ii', read: (access, stop) => readDt2Log(access, 2000, stop) } }

const INTERVAL = 2000, HISTORY = 150
const SERIES: { key: 'audio' | 'block'; title: string; className: string }[] = [{ key: 'audio', title: 'Audio', className: 'load-core1' }, { key: 'block', title: 'Busiest block', className: 'load-cpu' }]
type Point = { at: number; reading: { audio: number; block: number } | null }
/** none: no port of the machine (or two); stock: a port, but no answer to the link. */
type Status = 'unsupported' | 'idle' | 'connecting' | 'none' | 'stock' | 'ready'
const tenths = (percent: number | null | undefined) => percent == null ? null : Math.round(percent * 10)
const count = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many)
const kb = (bytes: number) => (bytes / 1024).toFixed(1) + ' KB'

// A route can change while a reply is in flight. Keep a single owner of the input until it closes.
const reading = new WeakSet<object>()
/** Status reads the identity, modules and load. A load window that hasn't moved is a gap. */
function useUnit(kind: UnitKind, request: (() => Promise<MidiAccessLike>) | null, initial?: MidiAccessLike, onMeter?: (access: MidiAccessLike) => void) {
  const [access, setAccess] = useState(initial)
  const [state, setState] = useState<{ status: Status; read?: UnitStatus; points: Point[]; now: number; error?: string }>({ status: request ? 'idle' : 'unsupported', points: [], now: 0 })
  useEffect(() => {
    if (!access) return
    let live = true, timer: ReturnType<typeof setTimeout> | undefined, windows: number | undefined, logAt = 0
    /* For a member who shares diagnostics, the unit's own log at the first reading and every ten minutes, as the
     * Octatrack's collector reads its log; nothing is read for it otherwise. A failed read waits for the next round. */
    const shareLog = async (set: UnitStatus['identity']['set']) => {
      if (!kind.log || !deviceLogWanted() || Date.now() - logAt < 600_000) return
      logAt = Date.now()
      try {
        const read = await kind.log.read(access, () => !live)
        if (live && read && read !== 'unsupported' && read.log) await reportDeviceLog(kind.log.machine, read.log, set)
      } catch { /* the next round asks again */ }
    }
    const tick = async () => {
      const input = findUnit(access, kind.port)?.input
      if (input && reading.has(input)) { timer = setTimeout(() => void tick(), 250); return }
      if (input) reading.add(input)
      try {
        const read = input ? await kind.read(access) : undefined
        if (!live) return
        const load = read?.load, fresh = load && load.windowPercent !== null && load.windows !== windows ? load : null
        windows = load?.windows
        setState(s => ({ status: read ? 'ready' : read === null ? 'stock' : 'none', read: read ?? undefined, now: Date.now(),
          points: [...s.points, { at: Date.now(), reading: fresh && { audio: tenths(fresh.windowPercent)!, block: tenths(fresh.windowPeakPercent) ?? 0 } }].slice(-HISTORY) }))
        // After the reading, never beside it: the log takes the same MIDI line.
        if (load) onMeter?.(access)
        if (read) await shareLog(read.identity.set)
      } catch (error) { if (live) setState(s => ({ ...s, error: (error as Error).message })) }
      finally { if (input) reading.delete(input) }
      if (live) timer = setTimeout(() => void tick(), INTERVAL)
    }
    void tick()
    return () => { live = false; clearTimeout(timer) }
  }, [access, kind, onMeter])
  const connect = () => {
    if (!request) return
    setState(s => ({ ...s, status: 'connecting', error: undefined }))
    request().then(setAccess, (error: Error) => setState(s => ({ ...s, status: 'idle', error: 'MIDI wasn’t allowed: ' + error.message })))
  }
  return { ...state, connect, clear: () => setState(s => ({ ...s, points: [] })) }
}

/** While browsing, only ask for LOAD on a unit already connected on Status. Never read or share the log here. */
export function ElektronLoadWidget({ device, access }: { device: DeviceProfile; access: MidiAccessLike }) {
  const rytm = device.id === 'analog-rytm-mkii'
  const kind = rytm ? RYTM_UNIT : MC_UNIT, read = rytm ? readRytmLoad : readMcLoad
  const [load, setLoad] = useState<McLoad | null>()
  useEffect(() => {
    let live = true, timer: ReturnType<typeof setTimeout>, windows: number | undefined
    const tick = async () => {
      const input = findUnit(access, kind.port)?.input
      if (!input) { setLoad(undefined); return }
      if (reading.has(input)) { timer = setTimeout(() => void tick(), 250); return }
      reading.add(input)
      const result = await read(access).catch(() => null).finally(() => reading.delete(input))
      if (!live) return
      if (!result || result === 'unsupported') { setLoad(undefined); return }
      setLoad(result.windows === windows ? null : result)
      windows = result.windows
      timer = setTimeout(() => void tick(), INTERVAL)
    }
    void tick()
    return () => { live = false; clearTimeout(timer) }
  }, [access, kind, read])
  if (load === undefined) return null
  return <LoadWidget name={device.name} href={'#' + kind.route} items={[
    { title: 'Audio', value: tenths(load?.windowPercent) },
    { title: 'Block peak', value: tenths(load?.windowPeakPercent) },
    { title: 'Since boot', label: 'Peak since power-on', value: tenths(load?.peakPercent) },
  ]} />
}

type UnitProps = { device: DeviceProfile; header?: ReactNode; request?: (() => Promise<MidiAccessLike>) | null
  access?: MidiAccessLike; onMeter?: (access: MidiAccessLike) => void }
/** Your Model:Cycles (mc-link.ts). */
export const ModelCyclesUnit = (props: UnitProps) => <ElektronUnit {...props} kind={MC_UNIT} />
/** Your Analog Rytm MKII (rytm-link.ts). */
export const RytmUnit = (props: UnitProps) => <ElektronUnit {...props} kind={RYTM_UNIT} />
/** Your Digitakt II (dt2-link.ts). */
export const Dt2Unit = (props: UnitProps) => <ElektronUnit {...props} kind={DT2_UNIT} />

/**
 * Your unit: the Octatrack's Status (OctatrackHub.tsx, as ZoomHub.tsx has it) over a Modwerk base's link, USB MIDI SysEx:
 * the base it runs, its live modules and its audio load. The Model:Cycles, the Analog Rytm MKII and the Digitakt II share
 * it (`kind`).
 * Beta only (App.tsx). `request` asks the browser for MIDI with SysEx; null where it has none.
 */
export function ElektronUnit({ device, header, request = browserMidi(), kind, access, onMeter }: UnitProps & { kind: UnitKind }) {
  const paused = useHiatus()
  const mobile = useMobileWorkspace()
  const { status, read, points, now, error, connect, clear } = useUnit(kind, request, mobile ? undefined : access, onMeter)
  const sharing = useSyncExternalStore(subscribeDiagnosticPreference, diagnosticPreference, diagnosticPreference).enabled, privacy = browserRequestsPrivacy()
  const identity = read?.identity, modules = read?.modules, load = read?.load, ready = status === 'ready'
  const last = points.at(-1), latest = ready && last && now - last.at <= 6000 ? last.reading : null
  const build = <a href={deviceHref(device.id, 'configuration')}>Build the base</a>
  const line: ReactNode = status === 'unsupported' ? 'This browser can’t use MIDI. Open this page in Chrome or Edge on a computer.'
    : status === 'connecting' ? 'Looking for your ' + device.name + '…'
    : status === 'none' ? 'No ' + device.name + ' over USB. Plug one in and switch it on.'
    : status === 'stock' ? 'Connected · no Modwerk base'
    : ready ? <>Connected · Modwerk base{modules && <> · {count(modules.active, 'module', 'modules')}</>}</>
    : 'Not connected'
  const off = !ready ? 'Connect your ' + device.name + ' to see its load.' : !load ? 'This base doesn’t measure its load. A newer one does.' : undefined
  const offCell = status === 'stock' ? <p className="hub-empty">It runs Elektron’s OS, or a base without the link.{paused ? ' New installs are paused.' : <> {build}, then send it over USB.</>}</p>
    : <p className="hub-empty">{status === 'none' ? 'No ' + device.name + ' over USB.' : 'Connect your ' + device.name + ' to read it.'}</p>

  if (mobile) return <div className="configuration-page">
    {header}
    <div className="page-heading"><div><h1>Your {device.name}</h1><p>Connecting your {device.name} needs Chrome or Edge on a computer.</p></div></div>
    <a className="button button-quiet" href={deviceHref(device.id)}>Open {device.name} page <Icon name="arrow" size={15} /></a>
  </div>
  return <div className="configuration-page octatrack-hub">
    {header ?? <header className="hub-page-heading"><div><h1>Your {device.name}</h1></div></header>}
    <div className="hub-split">
      <header className="hub-hero">
        <DeviceImage device={device} eager />
        <div><h2 className="hub-view-title">{device.name}</h2>
          <p role="status"><span className={'unit-led is-' + (ready ? 'on' : status === 'connecting' ? 'load' : 'off')} aria-hidden="true" />{line}</p>
          {error && <p role="alert">{error}</p>}
        </div>
        {status === 'idle' && <button className="button button-primary" onClick={connect}>Connect</button>}
      </header>
      <nav className="hub-nav" aria-label={'Your ' + device.name}>
        <div className="hub-nav-group">
          <h2 className="hub-nav-label">{device.name}</h2>
          <ul className="hub-nav-list">
            <li><a className="hub-nav-item" href={'#' + kind.route} aria-current="page"><Icon name="grid" size={16} /><span>Status</span></a></li>
            <li><a className="hub-nav-item" href={deviceHref(device.id, 'configuration')}><Icon name="sliders" size={16} /><span>{paused ? 'Open module set' : 'Build firmware'}</span></a></li>
          </ul>
        </div>
      </nav>
      <div className="hub-pane">
        <section className="hub-view hub-view-status" aria-label="Status"><div className="hub-console">
          <Meter area="hub-cell-cpu" title="Audio now" value={latest?.audio} note="Its share of the CPU, last half second" />
          <Meter area="hub-cell-dsp1" title="Peak block now" value={latest?.block} note="The busiest audio block, last half second" />
          <Meter area="hub-cell-dsp2" title="Peak since power-on" value={ready ? tenths(load?.peakPercent) : null} note={load ? count(load.windows, 'window', 'windows') + ' measured' : undefined} />
          <LoadChart points={points} now={now} series={SERIES} onClear={clear} off={off}
            note={latest ? 'Every two seconds while this page is open. Audio is the share of the CPU ' + kind.audio + '; the rest runs the screen and the sequencer.' : 'Waiting for the next reading.'} />
          <section className="hub-cell hub-cell-health" aria-labelledby="mc-base-cell">
            <h3 id="mc-base-cell">Base</h3>
            {!ready || !identity ? offCell : <>
              <p className="hub-test"><span className="unit-led is-on" aria-hidden="true" />Modwerk {identity.release === false ? 'development base' : 'base'} · link {identity.linkVersion}{identity.label && <> · {identity.label}</>}</p>
              <p className="hub-empty">{identity.set ? <>Set {identity.set.crc.toString(16).padStart(8, '0')} · {identity.set.bytes} bytes: the base and the modules flashed with it.</> : 'This base doesn’t report its set. A newer one does.'}</p>
              {identity.ramBoot.status === 'booted from RAM' && <p className="hub-empty">Running from RAM: a power cycle brings back the flashed OS.</p>}
              {kind.log && <p className="hub-empty">{sharing && privacy ? 'Its own log stays on the unit: this browser asks sites not to track it.' : sharing ? 'Its own log (load, overloads, freezes) goes with your diagnostics while this page is open.' : <>Its own log stays on the unit. <a href="#account/security">Share diagnostics</a> to send it with this page open.</>}</p>}
            </>}
          </section>
          <section className="hub-cell hub-cell-unit" aria-labelledby="mc-memory-cell">
            <h3 id="mc-memory-cell">Module memory</h3>
            {!ready ? offCell : !modules ? <p className="hub-empty">This base loads no modules over USB.{identity?.release ? '' : ' A newer one does.'}</p> : <>
              <p className="hub-test">{kb(modules.free)} free</p>
              <p className="hub-empty">Largest free block {kb(modules.largest)}.{modules.refusal !== 'none' && <> Last refused: {modules.refusal}.</>}</p>
            </>}
          </section>
          <section className="hub-cell hub-cell-history" aria-labelledby="mc-modules-cell">
            <div className="hub-cell-head"><h3 id="mc-modules-cell">On your {device.name}{modules && <> · {modules.active}</>}</h3></div>
            {!ready ? offCell : !modules?.modules.length ? <p className="hub-empty">{modules?.active ? 'The unit reports active modules without a list of names.' : modules ? 'No modules loaded. Modules kept over USB show here until the next power cycle.' : 'This base loads no modules over USB.'}</p>
              : <ul className="hub-history">{modules.modules.map(module => <li key={module.id}><span className="unit-led is-on" aria-hidden="true" /><span className="hub-history-name"><strong>{module.name || 'Unnamed module'}</strong></span><span className="hub-history-end"><small>{module.id}</small></span></li>)}</ul>}
          </section>
        </div></section>
      </div>
    </div>
  </div>
}
