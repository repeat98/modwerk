import { useHiatus } from '../components/hiatus-context'
import { useRef, useState } from 'react'
import { deviceHref, type DeviceProfile } from './registry'
import { DIGI_CORES, DIGI_MODS, estimateCombination, formatModuleSize, type DigiMod } from './digi-mods'
import { useMobileWorkspace } from '../hooks/useMobileWorkspace'
import { DigiModPreview } from './DigiModPreview'
import { Icon } from '../components/Icon'
import { ConfigurationHandoff } from '../components/ConfigurationHandoff'
import { downloadDigiSelection, parseDigiSelection } from '../config/digi-selection'
import type { Configuration, StorageLock } from '../config/workspace'
import { MemberGate } from '../community/MemberGate'
import { useDigiFirmware } from '../hooks/useDigiFirmware'
import { DigiFirmwarePanel } from '../components/DigiFirmwarePanel'
import { DigiBuildPanel } from '../components/DigiBuildPanel'
import { DigiCompatibilityPanel } from '../components/DigiCompatibilityPanel'
import { MACHINE_DEVICE, planBuild } from '../engine/elekloader/machine-build'
import { kitBudget, kitCapacityProblem, kitLimit } from '../engine/elekloader/kit-budget'
import { storageBudget, storageProblem } from '../engine/elekloader/mod-storage-budget'
import { ConfigurationHeader } from '../components/ConfigurationLayout'
import { useSetWords } from '../community/beta-ui'

export { DigiModCard, EmptyMachine, MachineLibrary } from './MachineLibrary'
export { DigiModPreview } from './DigiModPreview'
export { DigiModDetail } from './DigiModDetail'

type DigiDevice = DeviceProfile & { id: DigiMod['device'] }

export function DigiConfiguration({ device, configuration, configurations, onSelect, onDialog, onToggle, onImport, onStorageLock, onReport }: { device: DigiDevice; onReport: () => void; configuration?: Configuration; configurations: Configuration[]; onSelect: (id: string) => void; onDialog: (mode: 'create' | 'rename' | 'duplicate' | 'delete') => void; onToggle: (id: string) => void; onImport: (configuration: ReturnType<typeof parseDigiSelection>) => void; onStorageLock: (id: string, lock: StorageLock) => void }) {
  const w = useSetWords()
  const importRef = useRef<HTMLInputElement>(null), [buildResults, setBuildResults] = useState<HTMLDivElement | null>(null), [importError, setImportError] = useState(''), [importNotes, setImportNotes] = useState<string[]>([]), [exported, setExported] = useState('')
  const mobile = useMobileWorkspace()
  const paused = useHiatus()
  const firmware = useDigiFirmware(device.id, !mobile && !paused)
  const ids = configuration?.moduleIds ?? []
  const selection = DIGI_MODS.filter(mod => mod.device === device.id && ids.includes(mod.id))
  const estimate = estimateCombination(device.id, ids, firmware.firmware?.release)
  const releases = device.firmware?.releases
  const kitRelease = firmware.firmware?.release ?? (releases?.length === 1 ? releases[0] : undefined)
  const limit = kitLimit(device.id)
  const kit = limit !== undefined && kitRelease ? kitBudget(planBuild(device.id, kitRelease, ids).mods, limit) : undefined
  // Mod storage (Rytm, Analog Four): a set whose fields do not fit is refused here, before the build.
  const storage = kitRelease && ids.length ? storageBudget(MACHINE_DEVICE[device.id], planBuild(device.id, kitRelease, ids)) : undefined
  const budgetProblem = (kit && kitCapacityProblem(kit)) || storageProblem(storage, MACHINE_DEVICE[device.id])
  const usbPool = device.id === 'digitakt-ii'
  const memoryLabel = usbPool ? 'USB module memory' : 'Shared mod memory'
  const percent = Math.min(100, estimate.usedBytes / estimate.areaBytes * 100)
  const exportKey = JSON.stringify(configuration)
  const buildPanel = <DigiBuildPanel key={configuration?.id} device={device} firmware={firmware} moduleIds={ids} budgetProblem={budgetProblem}
    storage={configuration && { lock: configuration.storageLock, save: lock => onStorageLock(configuration.id, lock) }}
    onExport={() => { if (configuration) { downloadDigiSelection(configuration, device.id); setExported(exportKey) } }}
    exported={exported === exportKey} canExport={!!configuration} results={buildResults} />
  async function importBackup(file?: File) {
    if (!file) return
    setImportError(''); setImportNotes([])
    try { if (file.size > 32 * 1024) throw new Error(w.Set + ' backups must be smaller than 32 KB.'); const imported = parseDigiSelection(await file.text(), device.id); onImport(imported); setImportNotes(imported.notes) }
    catch(error) { setImportError(error instanceof Error ? error.message : 'Unable to import this ' + w.set + '.') }
  }
  return (
    <div className="configuration-page">
      <ConfigurationHeader kicker={'YOUR WORKSPACE · ' + device.name.toUpperCase()} meta={device.name + ' · OS ' + (device.firmware?.releases.join(' / ') ?? '') + ' · Changes save automatically on this device.'} emptyTitle={'No ' + device.name + ' ' + w.set + ' yet'} configuration={configuration} configurations={configurations} onSelect={onSelect} onDialog={onDialog} onImport={() => importRef.current?.click()} shareHref={'#forum/new?category=configs&machine=' + device.id} canReport={!!ids.length} onReport={onReport}/>
      <input ref={importRef} type="file" accept="application/json,.json" hidden aria-label={'Import ' + w.set + ' backup'} onChange={event => { void importBackup(event.target.files?.[0]); event.target.value = '' }}/>
      {importError && <p className="file-error" role="alert">{importError}</p>}
      {importNotes.length > 0 && <div className="import-notes" role="status"><strong>Imported from an older catalog</strong>{importNotes.map(note => <p key={note}>{note}</p>)}</div>}
      <div className="configuration-layout">
        <div className="configuration-main">
          <section className="configuration-section" aria-labelledby="digi-selection-title"><div className="section-title"><h2 id="digi-selection-title">Selected modules <span className="subtle">{selection.length}</span></h2><a className="text-button" href={deviceHref(device.id)}>Browse modules <Icon name="plus" size={14} /></a></div>
            {selection.length ? <ul className="selected-list">{selection.map(mod => <li key={mod.id}><a className="selected-module-link" href={deviceHref(device.id, 'module/' + mod.id)}><DigiModPreview mod={mod} compact /><span><strong>{mod.title}</strong><small>{mod.category} · {mod.author} · {formatModuleSize(mod.ramBytes)}</small></span></a><button className="icon-button" aria-label={'Remove ' + mod.title} onClick={() => onToggle(mod.id)}><Icon name="close" size={17} /></button></li>)}</ul>
              : <div className="selection-empty"><Icon name="grid" size={26} /><strong>No modules selected</strong><p>{'Find something in the library and add it to your ' + w.set + '.'}</p><a className="button button-quiet" href={deviceHref(device.id)}>Browse modules</a></div>}
          </section>
          <section className="configuration-section" aria-labelledby="digi-resources-title"><div className="section-title"><h2 id="digi-resources-title">Resources</h2><span className="subtle">core {DIGI_CORES[device.id].version}{DIGI_CORES[device.id].slots && ' · ' + DIGI_CORES[device.id].slots}</span></div>
            <div className={'resource-meter' + (estimate.fits ? '' : ' is-over')} role="meter" aria-valuemin={0} aria-valuemax={estimate.areaBytes} aria-valuenow={estimate.usedBytes} aria-label={memoryLabel}>
              <div className="resource-meter-head"><strong>{memoryLabel}</strong><span>{formatModuleSize(estimate.usedBytes)} of {formatModuleSize(estimate.areaBytes)}</span></div>
              <div className="resource-meter-track"><span style={{ width: percent + '%' }} /></div>
              <small>{usbPool
                ? estimate.fits ? 'Estimated module memory. The base uses separate memory.' : 'Over the USB module memory limit. Remove a module.'
                : estimate.fits ? 'Estimated from each mod’s code and data sizes; the build’s own check decides.' : 'Over the shared area: this set will not link. Remove a mod.'}</small>
            </div>
            {estimate.clashes.map((clash, index) => <p key={clash.claim + index} className="file-error" role="alert">{clash.mods.join(' and ')} cannot be used together: {clash.claim}.</p>)}
            {estimate.unmeasured.length > 0 && <p className="service-note">{estimate.unmeasured.length === 1 ? estimate.unmeasured[0] + ' has' : estimate.unmeasured.length + ' of these modules have'} no CPU cost measured on a unit{estimate.unmeasured.length > 1 ? ' (' + estimate.unmeasured.join(', ') + ')' : ''}. Large sets are untested; start with a few.</p>}
          </section>
          {!mobile && !paused && <section className="configuration-section" aria-labelledby="digi-firmware-title"><div className="section-title"><h2 id="digi-firmware-title">Base firmware</h2><span className="subtle">Read locally</span></div>
            <DigiFirmwarePanel name={device.name} releases={device.firmware?.releases ?? []} firmware={firmware} />
          </section>}
          <div ref={setBuildResults} className="build-results" />
        </div>
        <div className="configuration-checkout">
          <DigiCompatibilityPanel incompatible={!estimate.fits || !!estimate.clashes.length} hasSelection={!!selection.length} mobile={mobile} kit={kit} storage={storage} builderDevice={MACHINE_DEVICE[device.id]} />
          <div className="checkout-card">{mobile || paused
            ? <ConfigurationHandoff onExport={() => { if (configuration) { downloadDigiSelection(configuration, device.id); setExported(exportKey) } }} exported={exported === exportKey} canExport={!!configuration} />
            : budgetProblem ? buildPanel : <MemberGate action="build firmware" next={device.id + '/configuration'}>{buildPanel}</MemberGate>}</div>
        </div>
      </div>
    </div>
  )
}
