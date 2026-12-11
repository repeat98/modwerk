import { useMobileWorkspace } from '../hooks/useMobileWorkspace'
import { isLiveModule } from '../catalog/module-cautions'
import { ConfigurationHandoff } from '../components/ConfigurationHandoff'
import { DigiModPreview } from './DigiModPreview'
export { DigiModPreview } from './DigiModPreview'
export { DigiModDetail } from './DigiModDetail'
import { useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { downloadDigiSelection, parseDigiSelection } from '../config/digi-selection'
import { Icon } from '../components/Icon'
import { BookmarkButton } from '../components/BookmarkButton'
import { BookmarksEmpty } from '../components/BookmarksEmpty'
import { assetUrl } from '../hosting'
import { projectMachineForDevice } from '../projects/projects'
import { issueRepository } from '../community/report-context'
import type { Configuration, StorageLock } from '../config/workspace'
import { LIBRARY_CATEGORY_LABELS, STANDALONE_NOTE, type FirmwareModule, type ModuleCategory } from '../catalog/modules'
import type { CatalogBrowse } from '../catalog/catalog-browse'
import { AVAILABLE_MODULES } from '../catalog/availability'
import type { AddBlock } from '../catalog/add-blocks'
import { moduleStability, STABILITY_NOTE } from '../catalog/module-stability'
import { AddButton, CardFacts, CardProof, CardStats, ModuleCard } from '../components/ModuleCard'
import { LIMIT_REACHED } from '../catalog/set-limit'
import { BuildButton, LibraryTools } from '../components/LibraryTools'
import { BETA_JOIN_MACHINES, betaJoinButton, type BetaPlaces } from '../community/beta-join'
import { LibraryResultsBar } from '../components/LibraryResultsBar'
import { compareModules, downloadCoverage, downloadPeriod, periodCoverage, type ModuleStatistics } from '../community/module-statistics'
import { DownloadPeriodContext } from '../community/download-period'
import { DeviceImage, PhotoCredit } from './DeviceImage'
import { ALL_MACHINES, DEVICES, DEVICES_BY_ID, DT2_UNIT_ROUTE, MC_UNIT_ROUTE, RYTM_UNIT_ROUTE, STATUS_LABELS, deviceHref, deviceSteps, deviceTitle, readyForMods, stepsDone, type DeviceProfile } from './registry'
import { MACHINE_STACK } from './machine-contract'
import { coreBuildPreviewOpen, isCoreBuildPreview } from '../engine/elekloader/protocol'
import { useCommunity } from '../community/context'
import { hasBetaUi } from '../community/beta-access'
import { DIGI_CORES, DIGI_DEVICES, DIGI_MODS, estimateCombination, type DigiMod } from './digi-mods'
import { ZOOM_EFFECTS, isZoomSetDevice, matchesZoomEffect, zoomEffectAuthor, zoomEffectReleasedAt } from './zoom-effects'
import { zoomHubHref } from './zoom-hub-route'
import { ZoomEffectCard } from './ZoomEffectDetail'
import { DT2_BASE_EFFECTS, matchesBaseEffect } from './dt2-base-effects'
import { BaseEffectCard } from './Dt2BaseEffect'
import { MemberGate } from '../community/MemberGate'
import { useDigiFirmware } from '../hooks/useDigiFirmware'
import { DigiFirmwarePanel } from '../components/DigiFirmwarePanel'
import { DigiBuildPanel } from '../components/DigiBuildPanel'
import { DigiCompatibilityPanel } from '../components/DigiCompatibilityPanel'
import { planBuild } from '../engine/elekloader/machine-build'
import { dt2KitBudget, dt2KitProblem } from '../engine/elekloader/dt2-kit-budget'
import { ConfigurationHeader } from '../components/ConfigurationLayout'
import { digiMatchesQuery, octatrackMatchesQuery } from '../catalog/module-search'
import { useModuleAudioPreviews } from '../components/audio-preview-context'
import { ModuleAudioCardCover } from '../components/ModuleAudioPreview'
import { useSetWords } from '../community/beta-ui'
import { DEVELOP_PITCH, UNLOCK_NOTE, developHref } from '../overview/overview'

type DigiDevice = DeviceProfile & { id: DigiMod['device'] }
const STEP_LABELS = { done: 'Done', started: 'Started', open: 'Open' } as const
// What an empty machine page says, per family: how its mods are made, how to start and what never to share.
const FAMILY_PAGE: Record<DeviceProfile['family'], { invite: string; unlock: string; start: (id: string) => [string, ReactNode][]; risk: [string, string] }> = {
  elektron: {
    invite: 'Nobody has published a working mod for this machine yet. Modwerk never hosts firmware: every build starts from the stock OS file each owner downloads from Elektron, so the work is in understanding that file and sharing only your own code.',
    unlock: UNLOCK_NOTE,
    start: id => [
      ['Study the stock OS file', 'Work from your own download of the newest OS. Record hashes and structure, never the file’s contents.'],
      ['Propose a device profile', <>Open a PR with <code>sdk/machines/{id}/machine.json</code>: OS releases and hashes, file format, flashing and recovery steps.</>],
      ['Build a core, then a first mod', 'A core reserves memory and shares hooks so mods combine. Your first mod ships with documentation and test evidence.'],
    ],
    risk: ['Never attach firmware', 'Do not put OS files, stock effects, memory dumps or extracted Elektron code in a PR, issue or forum post. Share hashes, notes and your own source only.'],
  },
  zoom: {
    invite: 'Modwerk lists no effects for this pedal yet. Its effects are separate files that load on the stock firmware, which is never modified, so the work is in the effect format and in sharing only your own code.',
    unlock: 'Opening the pedal to Modwerk needs programming experience. Modwerk’s module contract for Zoom effects is in force on the MS-70CDR, and a listed effect carries no code from Zoom’s own effects.',
    start: id => [
      ['Study the effect format', 'Work from public research and your own builds. Record structure and behaviour, never the contents of Zoom’s own effects or firmware.'],
      ['Update the device profile', <>Open a PR on <code>sdk/machines/{id}/machine.json</code>: tested firmware versions, install and recovery steps, limits measured on the pedal.</>],
      ['Build a first effect without Zoom code', 'Link it with ZoomMultistompZDL’s own runtime, so it carries no code from Zoom’s effects, and release it. It ships with documentation and test evidence from the pedal (docs/ZDL_MODULE_CONTRACT.md).'],
    ],
    risk: ['Never attach firmware', 'Do not put OS files, stock effects, memory dumps or extracted Zoom code in a PR, issue or forum post. Share hashes, notes and your own source only.'],
  },
  erica: {
    invite: 'Modwerk lists no mods for this machine yet. Erica Synths publishes its firmware source under GPL-3.0, so a mod is a change to that source, built into an SD-card update. Nothing has to be reverse engineered.',
    unlock: 'Opening it to Modwerk needs programming experience: a Modwerk base built from the source and a module contract. After that, its mods start from the same starter prompt as every other module.',
    start: () => [
      ['Build the source', 'Build Erica Synths’ firmware with the toolchain its README names, and check that two builds give the same image.'],
      ['Boot a marked build', 'Change the start-up screen so it shows the build is modified, install it from the SD card, then put the official update back the same way.'],
      ['Agree the base, then a first mod', 'A Modwerk base adds shared hooks to the source so mods combine. Your first mod ships with its source, documentation and test evidence from the unit.'],
    ],
    risk: ['Keep the bootloader', 'Update only from the SD card. Never run the full-flash or bootloader targets: if writing the bootloader fails, only a debug probe brings the unit back. Share source, not built images.'],
  },
}

function kib(bytes: number) { return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MiB' : (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + ' KiB' }

export function DigiModCard({ mod, selected, statistics, compared, canCompare, onToggle, onCompare, onBrowse }: { mod: DigiMod; selected: boolean; statistics?: ModuleStatistics; compared: boolean; canCompare: boolean; onToggle: () => void; onCompare: () => void; onBrowse?: () => void }) {
  const href = deviceHref(mod.device, 'module/' + mod.id)
  const id = mod.device + '-' + mod.id
  const { clips } = useModuleAudioPreviews(id)
  const [prepare, setPrepare] = useState(false)
  const stability = moduleStability(statistics, { hardware: mod.hardware ? 'Author-tested on hardware.' : 'Author release, not yet tested in Modwerk.' })
  return <article className={'module-card ' + (selected ? 'is-selected' : '')} data-category={mod.libraryCategory}>
    {clips.length ? <ModuleAudioCardCover id={id} name={mod.title} summary={mod.summary} href={href} onBrowse={onBrowse} clip={clips[0]} prepare={prepare} onPrepare={() => setPrepare(true)}><DigiModPreview mod={mod} card /></ModuleAudioCardCover> :
      <a href={href} onClick={onBrowse} onAuxClick={onBrowse} className="module-cover" aria-label={'View ' + mod.title}><DigiModPreview mod={mod} card /><div className="hover-info"><span>{mod.summary}</span><strong>Explore module <Icon name="arrow" size={15} /></strong></div></a>}
    <BookmarkButton id={id} name={mod.title} />
    <div className="module-card-body">
      <div className="module-card-title">
        <div className="module-card-heading"><a href={href} onClick={onBrowse} onAuxClick={onBrowse}>{mod.title}</a><div className="card-release"><span className="card-version">v{mod.version}</span></div></div>
        <AddButton name={mod.title} selected={selected} onToggle={onToggle} />
      </div>
      <CardFacts name={mod.author} url={mod.repository} contributors={mod.contributors} category={mod.libraryCategory} type={mod.category} />
      <div className="card-bottom"><CardProof stability={stability} statistics={statistics} name={mod.title + ' for ' + DEVICES_BY_ID[mod.device].name} compared={compared} canCompare={canCompare} onCompare={onCompare} /><CardStats statistics={statistics}><span className="card-stat" title="Memory the module takes">{kib(mod.ramBytes)}<span className="sr-only"> memory</span></span></CardStats></div>
    </div>
  </article>
}

// All machines: every mod in one library, grouped by machine. Adding a mod puts it in that machine's configuration.
type AllMachinesLibraryProps = {
  query: string
  onBrowse?: (browse: CatalogBrowse) => void
  machinePicker?: ReactNode | ((summary: string) => ReactNode)
  category?: ModuleCategory
  octatrackModules: readonly FirmwareModule[]
  octatrackSelected: string[]
  onToggleOctatrack: (id: string) => void
  digiSelected: Partial<Record<DigiMod['device'], string[]>>
  onToggleDigi: (device: DigiMod['device'], id: string) => void
  // Each Zoom pedal's set (machine id → effect ids); Sync on the pedal page brings the pedal to it.
  zoomSelected?: Record<string, string[]>
  onToggleZoom?: (device: string, id: string) => void
  family: string
  onFamilyChange: (value: string) => void
  // The Octatrack library's Live filter (module-cautions.ts isLiveModule); other machines carry no Live badge.
  liveOnly?: boolean
  onLiveOnlyChange?: (value: boolean) => void
  sort: string
  onSortChange: (value: string) => void
  statistics: readonly ModuleStatistics[] | null
  // What adding each Octatrack module would do to the current configuration, by module id.
  octatrackBlocks?: Record<string, AddBlock>
  onSwapOctatrack?: (id: string, removeIds: readonly string[]) => void
  comparison: readonly string[]
  onCompare: (id: string) => void
  onOpenComparison: () => void
  viewedModuleVersions: Record<string, string>
  moduleBaseline: readonly string[] | null
}

// One mounted library keeps its machine picker, heading and controls in place while the collection changes.
// On phones the machine picker sits in the category row and the results bar renders into resultsSlot, beneath it.
type MachineLibraryProps = AllMachinesLibraryProps & {
  device?: DeviceProfile; children?: ReactNode; categoryNav?: ReactNode; onClearSearch?: () => void; onClearQuery?: () => void
  phone?: boolean; resultsSlot?: HTMLElement | null; octatrackCatalogue?: readonly FirmwareModule[]
  buildHref?: string; buildLabel?: string; buildText?: string; betaUi?: boolean
  // For a visitor without beta access (App.tsx): the open beta places, null while they load. A beta-only machine's
  // Build firmware button then invites into the beta. Undefined for testers and while the session loads: Build firmware.
  betaPlaces?: BetaPlaces | null
  // The Bookmarked page: only these modules (ids as in bookmarks.ts), across all machines.
  bookmarked?: readonly string[]
}

export function MachineLibrary({ device, query, category, octatrackModules, octatrackSelected, onToggleOctatrack, digiSelected, onToggleDigi, zoomSelected = {}, onToggleZoom, family, onFamilyChange, liveOnly: liveChosen = false, onLiveOnlyChange, sort, onSortChange, statistics, octatrackBlocks, onSwapOctatrack, comparison, onCompare, onOpenComparison, viewedModuleVersions, moduleBaseline, machinePicker, categoryNav, children, onClearSearch, onClearQuery, onBrowse, phone = false, resultsSlot, octatrackCatalogue = AVAILABLE_MODULES, buildHref, buildLabel, buildText, betaUi = false, betaPlaces, bookmarked }: MachineLibraryProps) {
  const w = useSetWords()
  const { session } = useCommunity()
  const heading = useRef<HTMLHeadingElement>(null)
  const kept = (id: string) => !bookmarked || bookmarked.includes(id)
  // The Digitakt II's effects built into its base, on its library and All mods; never Bookmarked (nothing to keep).
  const baseEffects = (scope: ModuleCategory | undefined, search: string) => !bookmarked && (!device || device.id === 'digitakt-ii')
    ? DT2_BASE_EFFECTS.filter(effect => (!scope || effect.category === scope) && matchesBaseEffect(effect, search)) : []
  const octatrack = octatrackModules.filter(module => kept(module.id))
  const term = query.toLowerCase().trim()
  const canOpenBuild = (id: string) => betaUi || !isCoreBuildPreview(id)
  const betaJoin = (target: DeviceProfile) => betaPlaces !== undefined && !betaUi && BETA_JOIN_MACHINES.includes(target.id) ? betaJoinButton(betaPlaces, target.name) : undefined
  const hasMods = !device || device.status === 'available' || device.status === 'preview'
  const deviceJoin = device && hasMods ? betaJoin(device) : undefined
  const families = Array.from(new Set([
    ...(!device || device.id === 'octatrack' ? octatrackCatalogue.map(module => module.type) : []),
    ...DIGI_MODS.filter(mod => !device || mod.device === device.id).map(mod => mod.category),
    ...ZOOM_EFFECTS.filter(effect => !device || effect.machine === device.id).map(effect => effect.type),
    ...(!device || device.id === 'digitakt-ii' ? DT2_BASE_EFFECTS.map(effect => effect.type) : []),
  ]))
  const libraryFamily = families.includes(family) ? family : 'all'
  const liveFilter = device?.id === 'octatrack' ? onLiveOnlyChange : undefined, liveOnly = !!liveFilter && liveChosen
  // Each module in view before the type filter, by type: the phone type sheet counts what each choice would show.
  const scopeFamilies = [
    ...(!device || device.id === 'octatrack' ? octatrackCatalogue.filter(module => kept(module.id) && (!category || module.category === category) && octatrackMatchesQuery(module, query) && (!liveOnly || isLiveModule(module.id, statistics?.find(item => item.module_id === module.id)))).map(module => module.type) : []),
    ...DIGI_MODS.filter(mod => (!device || mod.device === device.id) && kept(mod.device + '-' + mod.id) && (!category || mod.libraryCategory === category) && digiMatchesQuery(mod, query)).map(mod => mod.category),
    ...ZOOM_EFFECTS.filter(effect => (!device || effect.machine === device.id) && kept(effect.machine + '-' + effect.id) && (!category || effect.category === category) && matchesZoomEffect(effect, query)).map(effect => effect.type),
    ...baseEffects(category, query).map(effect => effect.type),
  ]
  const typeCounts = families.map(value => ({ value, count: scopeFamilies.filter(item => item === value).length })).filter(option => option.count || option.value === libraryFamily)
  // The Digitakt II's effects built into its base (dt2-base-effects.ts) list after its modules: pages, never in a set
  // or Bookmarked. Each entry is a module (mod) or such an effect (effect), keyed as the library keys them.
  const digiGroups = DIGI_DEVICES.filter(id => !device || device.id === id).map(id => ({
    id,
    entries: [
      ...DIGI_MODS.filter(mod => mod.device === id && kept(id + '-' + mod.id) && (!category || mod.libraryCategory === category) && (libraryFamily === 'all' || mod.category === libraryFamily) && digiMatchesQuery(mod, query))
        .map(mod => ({ key: id + '-' + mod.id, mod, effect: undefined, sortable: {id: id + '-' + mod.id, name: mod.title, authorName: mod.author, updatedAt: mod.updatedAt} })),
      ...(id === 'digitakt-ii' ? baseEffects(category, query).filter(effect => libraryFamily === 'all' || effect.type === libraryFamily) : [])
        .map(effect => ({ key: effect.key, mod: undefined, effect, sortable: {id: effect.key, name: effect.title, authorName: effect.authorName} })),
    ].sort((a, b) => compareModules(a.sortable, b.sortable, sort, statistics)),
  }))
  // Zoom pedals: effect files installed one by one onto the pedal, so no set, build or memory estimate.
  const zoomGroups = DEVICES.filter(item => item.family === 'zoom' && (!device || device.id === item.id)).map(item => ({
    device: item,
    effects: ZOOM_EFFECTS.filter(effect => effect.machine === item.id && kept(item.id + '-' + effect.id) && (!category || effect.category === category) && (libraryFamily === 'all' || effect.type === libraryFamily) && matchesZoomEffect(effect, query))
      .sort((a, b) => compareModules({id: item.id + '-' + a.id, name: a.name, authorName: zoomEffectAuthor(a), updatedAt: zoomEffectReleasedAt(a)}, {id: item.id + '-' + b.id, name: b.name, authorName: zoomEffectAuthor(b), updatedAt: zoomEffectReleasedAt(b)}, sort, statistics)),
  }))
  const mobile = useMobileWorkspace()
  function browseResults() {
    onBrowse?.({
      route: !device ? 'all' + (category ? '/' + category : '') : deviceHref(device.id, category ?? '').slice(1),
      query, family: libraryFamily, sort,
      ids: [...(!device || device.id === 'octatrack' ? octatrack.map(module => module.id) : []), ...digiGroups.flatMap(group => group.entries.map(entry => entry.key)), ...zoomGroups.flatMap(group => group.effects.map(effect => group.device.id + '-' + effect.id))],
    })
  }
  const groups: { device: DeviceProfile; count: number; cards: ReactNode[] }[] = [
    ...(!device || device.id === 'octatrack' ? [{device: DEVICES_BY_ID.octatrack, count: octatrack.length, cards: octatrack.map(module => <ModuleCard key={module.id} module={module} selected={octatrackSelected.includes(module.id)} statistics={statistics?.find(item => item.module_id === module.id)} viewedVersion={viewedModuleVersions[module.id]} baseline={moduleBaseline} compared={comparison.includes(module.id)} canCompare={comparison.length < 3 || comparison.includes(module.id)} onToggle={() => onToggleOctatrack(module.id)} onCompare={() => onCompare(module.id)} onBrowse={browseResults} block={octatrackBlocks?.[module.id]} onSwap={removeIds => onSwapOctatrack?.(module.id, removeIds)} />)}] : []),
    ...digiGroups.map(({ id, entries }) => ({device: DEVICES_BY_ID[id], count: entries.length, cards: entries.map(({ mod, effect }) => effect ? <BaseEffectCard key={effect.key} effect={effect} onBrowse={browseResults} /> : mod && <DigiModCard key={mod.id} mod={mod} selected={digiSelected[id]?.includes(mod.id) ?? false} statistics={statistics?.find(item => item.module_id === id + '-' + mod.id)} onToggle={() => onToggleDigi(id, mod.id)} compared={comparison.includes(id + '-' + mod.id)} canCompare={comparison.length < 3 || comparison.includes(id + '-' + mod.id)} onCompare={() => onCompare(id + '-' + mod.id)} onBrowse={browseResults} />)})),
    ...zoomGroups.map(({ device: pedal, effects }) => ({device: pedal, count: effects.length, cards: effects.map(effect => <ZoomEffectCard key={effect.id} effect={effect} selected={(zoomSelected[pedal.id] ?? []).includes(effect.id)} onToggle={() => onToggleZoom?.(pedal.id, effect.id)} statistics={statistics?.find(item => item.module_id === pedal.id + '-' + effect.id)} compared={comparison.includes(pedal.id + '-' + effect.id)} canCompare={comparison.length < 3 || comparison.includes(pedal.id + '-' + effect.id)} onCompare={() => onCompare(pedal.id + '-' + effect.id)} onBrowse={browseResults} />)})),
  ]
  const total = groups.reduce((sum, group) => sum + group.count, 0)
  const shownGroups = groups.filter(group => group.count)
  const onlyGroup = !device && shownGroups.length === 1 ? shownGroups[0].device : undefined
  const resultsSummary = !hasMods ? 'No modules yet · ' + device?.name : term ? total + ' ' + (total === 1 ? 'result' : 'results') + ' for “' + query.trim() + '”' : total + ' ' + (total === 1 ? 'module' : 'modules') + ' · ' + ((device ?? onlyGroup)?.name ?? (bookmarked ? 'Bookmarked' : 'All machines'))
  const filtered = !!term || libraryFamily !== 'all' || liveOnly
  function clearFilter(clear: () => void) { clear(); heading.current?.focus({ preventScroll: true }) }
  const days = downloadPeriod(sort) ?? 0
  const countLabel = total + (total === 1 ? ' module' : ' modules') + (device?.firmware ? ' · OS ' + device.firmware.releases.join(' / ') : '')
  const projectMachine = device && projectMachineForDevice(device.id)
  const projectLink = device && projectMachine && <p className="machine-external-projects"><a href={assetUrl('projects/') + '?machine=' + projectMachine}>Other projects for {device.name} <Icon name="arrow" size={14} /></a></p>
  // An empty Bookmarked page drops the toolbar and notes: there is nothing to sort or filter yet.
  if (bookmarked && !total && !filtered) return <div className="library-page module-library">
    <header className="page-heading catalog-heading"><h1 ref={heading} tabIndex={-1}>Bookmarked</h1></header>
    <BookmarksEmpty member={!!session.user?.verified} libraryHref={deviceHref(ALL_MACHINES)} />
  </div>
  return <DownloadPeriodContext.Provider value={days}><div className="library-page module-library">
    <header className={machinePicker || phone ? 'sr-only' : 'page-heading catalog-heading'}>
      <h1 ref={heading} tabIndex={-1}>{bookmarked ? 'Bookmarked' : category ? LIBRARY_CATEGORY_LABELS[category] : device ? 'Module library' : 'All mods'}</h1>
      {!machinePicker && !phone && <span className="catalog-count">{countLabel}</span>}
    </header>
    {category === 'standalone' && <p className="service-note">{STANDALONE_NOTE}</p>}
    {phone && projectLink}
    {phone ? resultsSlot && createPortal(<LibraryResultsBar summary={resultsSummary} sort={sort} onSortChange={onSortChange} family={libraryFamily} onFamilyChange={onFamilyChange} liveOnly={liveOnly} onLiveOnlyChange={liveFilter} families={typeCounts} allCount={scopeFamilies.length} disabled={!hasMods} />, resultsSlot) : <LibraryTools family={libraryFamily} families={typeCounts.map(option => option.value)} onFamilyChange={onFamilyChange} liveOnly={liveOnly} onLiveOnlyChange={liveFilter} sort={sort} onSortChange={onSortChange} comparisonCount={comparison.length} onCompare={onOpenComparison} buildHref={!hasMods ? null : deviceJoin ? deviceJoin.href : buildHref ?? deviceHref(device?.id ?? 'octatrack', 'configuration')} buildLabel={!hasMods ? 'No modules to build yet' : deviceJoin?.label ?? buildLabel ?? 'Build firmware for ' + (device?.name ?? 'Octatrack')} categoryNav={categoryNav} categoryLabel={category && LIBRARY_CATEGORY_LABELS[category]} machine={typeof machinePicker === 'function' ? machinePicker(countLabel) : machinePicker} disabled={!hasMods} build={(!device || canOpenBuild(device.id)) && (device?.family !== 'zoom' || isZoomSetDevice(device.id))} buildText={deviceJoin?.text ?? buildText ?? (device?.family === 'zoom' ? 'Your ' + device.name : undefined)} buildJoin={!!deviceJoin} />}
    {hasMods && (term || libraryFamily !== 'all' || liveOnly) && <div className="library-active-filters" role="group" aria-label="Active filters">
      <span>Filtered by</span>
      {term && onClearQuery && <button type="button" aria-label={'Remove search “' + query.trim() + '”'} onClick={() => clearFilter(onClearQuery)}><span>Search: {query.trim()}</span><Icon name="close" size={14} /></button>}
      {libraryFamily !== 'all' && <button type="button" aria-label={'Remove type filter ' + libraryFamily} onClick={() => clearFilter(() => onFamilyChange('all'))}><span>Type: {libraryFamily}</span><Icon name="close" size={14} /></button>}
      {liveOnly && <button type="button" aria-label="Remove Stable filter" onClick={() => clearFilter(() => liveFilter?.(false))}><span>Stable</span><Icon name="close" size={14} /></button>}
      {[term, libraryFamily !== 'all', liveOnly].filter(Boolean).length > 1 && onClearSearch && <button type="button" className="filter-clear-all" onClick={() => clearFilter(onClearSearch)}>Clear filters</button>}
    </div>}
    {(!device || device.id === 'octatrack') && Object.values(octatrackBlocks ?? {}).some(block => block.kind === 'limit') && <p className="library-limit-note" role="status"><Icon name="lock" size={16} /><span>{LIMIT_REACHED}</span></p>}
    {shownGroups.map(group => <section key={group.device.id} className={'machine-section' + (onlyGroup ? ' is-only-group' : '')} aria-labelledby={!device ? 'machine-' + group.device.id : undefined}>
      {!device && <div className="library-subheading"><span id={'machine-' + group.device.id}>{group.device.name} <span className="subtle">· {group.count} {group.count === 1 ? 'module' : 'modules'}{group.device.status === 'preview' ? ' · preview' : ''}</span></span><div className="machine-library-actions"><a className="text-button" href={deviceHref(group.device.id)}>Open {group.device.name} library <Icon name="arrow" size={13} /></a>{group.device.family === 'zoom' && isZoomSetDevice(group.device.id) && <a className="button button-primary" href={zoomHubHref(group.device.id)}><Icon name="sliders" size={16}/>Your {group.device.name}</a>}{group.device.id !== 'octatrack' && group.device.family !== 'zoom' && canOpenBuild(group.device.id) && (betaJoin(group.device) ? <BuildButton join {...betaJoin(group.device)} /> : <a className="button button-primary" href={deviceHref(group.device.id,'configuration')} aria-label={(mobile ? 'Open configuration for ' : 'Build firmware for ') + group.device.name}><Icon name="sliders" size={16}/>{mobile ? 'Open configuration' : 'Build firmware'}</a>)}</div></div>}
      <div className="module-grid">{group.cards}</div>
    </section>)}
    {hasMods ? <>
      <p className="popularity-note">{statistics ? days ? periodCoverage(days, statistics[0]?.dailyStarted) : downloadCoverage(statistics[0]?.downloadsStarted) : 'Popularity counts are currently unavailable.'}{' ' + STABILITY_NOTE}{device && sort === 'recent' && device.id !== 'octatrack' && ' Addition dates are not available yet; this sort uses name order.'}</p>
      {!total && <div className="no-results"><Icon name={filtered ? 'search' : category === 'standalone' ? 'lock' : 'grid'} size={30} /><h2>{filtered ? 'No modules found' : 'No ' + (category ? LIBRARY_CATEGORY_LABELS[category].toLowerCase() : 'modules') + ' here yet'}</h2><p>{filtered ? liveOnly ? 'No Stable module matches. Switch off Stable, or try another name or type.' : 'Try another name, type or author.' : 'Be the first to publish one: every machine follows the same SDK.'}</p>{onClearSearch && (filtered) ? <button className="button button-quiet" onClick={() => clearFilter(onClearSearch)}>{libraryFamily !== 'all' || liveOnly ? 'Clear filters' : 'Clear search'}</button> : <a className="button button-quiet" href={filtered ? deviceHref(device?.id ?? ALL_MACHINES) : issueRepository() + '/blob/main/docs/SDK.md'}>Browse modules</a>}</div>}
      {children}
      {device && <div className="library-note"><span className="status-dot" /><p>{device.id === 'octatrack' ? 'This catalog follows an experimental build. Review each module before preparing a ' + w.set + '.' : 'Built from each author’s pinned public release, with credit and licence.'}</p></div>}
      {device && device.id !== 'octatrack' && <StackLadder device={device} />}
      {!device && !bookmarked && <section className="machine-section"><div className="library-subheading"><span>No mods yet</span><span className="subtle">Help open the next machine</span></div><div className="machine-chips">{DEVICES.filter(machine => machine.status === 'research' || machine.status === 'open').map(machine => <a key={machine.id} href={deviceHref(machine.id)} className={'machine-chip is-' + machine.status}>{machine.name}{machine.variants && <small> {machine.variants.join(' · ')}</small>}</a>)}</div></section>}
    </> : device && <EmptyMachine device={device} embedded />}
    {!phone && projectLink}
  </div></DownloadPeriodContext.Provider>
}

export function DigiConfiguration({ device, configuration, configurations, onSelect, onDialog, onToggle, onImport, onStorageLock, onReport }: { device: DigiDevice; onReport: () => void; configuration?: Configuration; configurations: Configuration[]; onSelect: (id: string) => void; onDialog: (mode: 'create' | 'rename' | 'duplicate' | 'delete') => void; onToggle: (id: string) => void; onImport: (configuration: ReturnType<typeof parseDigiSelection>) => void; onStorageLock: (id: string, lock: StorageLock) => void }) {
  const w = useSetWords()
  const importRef = useRef<HTMLInputElement>(null), [buildResults, setBuildResults] = useState<HTMLDivElement | null>(null), [importError, setImportError] = useState(''), [importNotes, setImportNotes] = useState<string[]>([]), [exported, setExported] = useState('')
  const mobile = useMobileWorkspace()
  const firmware = useDigiFirmware(device.id, !mobile)
  const ids = configuration?.moduleIds ?? []
  const selection = DIGI_MODS.filter(mod => mod.device === device.id && ids.includes(mod.id))
  const estimate = estimateCombination(device.id, ids, firmware.firmware?.release)
  const releases = device.firmware?.releases
  const kitRelease = firmware.firmware?.release ?? (releases?.length === 1 ? releases[0] : undefined)
  const kit = device.id === 'digitakt-ii' && kitRelease ? dt2KitBudget(planBuild(device.id, kitRelease, ids).mods) : undefined
  const kitProblem = kit && dt2KitProblem(kit)
  const percent = Math.min(100, estimate.usedBytes / estimate.areaBytes * 100)
  const exportKey = JSON.stringify(configuration)
  const buildPanel = <DigiBuildPanel key={configuration?.id} device={device} firmware={firmware} moduleIds={ids} kitProblem={kitProblem}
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
            {selection.length ? <ul className="selected-list">{selection.map(mod => <li key={mod.id}><a className="selected-module-link" href={deviceHref(device.id, 'module/' + mod.id)}><DigiModPreview mod={mod} compact /><span><strong>{mod.title}</strong><small>{mod.category} · {mod.author} · {kib(mod.ramBytes)}</small></span></a><button className="icon-button" aria-label={'Remove ' + mod.title} onClick={() => onToggle(mod.id)}><Icon name="close" size={17} /></button></li>)}</ul>
              : <div className="selection-empty"><Icon name="grid" size={26} /><strong>No modules selected</strong><p>{'Find something in the library and add it to your ' + w.set + '.'}</p><a className="button button-quiet" href={deviceHref(device.id)}>Browse modules</a></div>}
          </section>
          <section className="configuration-section" aria-labelledby="digi-resources-title"><div className="section-title"><h2 id="digi-resources-title">Resources</h2><span className="subtle">core {DIGI_CORES[device.id].version}{DIGI_CORES[device.id].slots && ' · ' + DIGI_CORES[device.id].slots}</span></div>
            <div className={'resource-meter' + (estimate.fits ? '' : ' is-over')} role="meter" aria-valuemin={0} aria-valuemax={estimate.areaBytes} aria-valuenow={estimate.usedBytes} aria-label="Shared mod memory">
              <div className="resource-meter-head"><strong>Shared mod memory</strong><span>{kib(estimate.usedBytes)} of {kib(estimate.areaBytes)}</span></div>
              <div className="resource-meter-track"><span style={{ width: percent + '%' }} /></div>
              <small>{estimate.fits ? 'Estimated from each mod’s code and data sizes; the build’s own check decides.' : 'Over the shared area: this set will not link. Remove a mod.'}</small>
            </div>
            {estimate.clashes.map((clash, index) => <p key={clash.claim + index} className="file-error" role="alert">{clash.mods.join(' and ')} cannot be used together: {clash.claim}.</p>)}
            {estimate.unmeasured.length > 0 && <p className="service-note">{estimate.unmeasured.length === 1 ? estimate.unmeasured[0] + ' has' : estimate.unmeasured.length + ' of these modules have'} no CPU cost measured on a unit{estimate.unmeasured.length > 1 ? ' (' + estimate.unmeasured.join(', ') + ')' : ''}. Large sets are untested; start with a few.</p>}
          </section>
          {!mobile && <section className="configuration-section" aria-labelledby="digi-firmware-title"><div className="section-title"><h2 id="digi-firmware-title">Base firmware</h2><span className="subtle">Read locally</span></div>
            <DigiFirmwarePanel name={device.name} releases={device.firmware?.releases ?? []} firmware={firmware} />
          </section>}
          <div ref={setBuildResults} className="build-results" />
        </div>
        <div className="configuration-checkout">
          <DigiCompatibilityPanel incompatible={!estimate.fits || !!estimate.clashes.length} hasSelection={!!selection.length} mobile={mobile} kit={kit} />
          <div className="checkout-card">{mobile
            ? <ConfigurationHandoff onExport={() => { if (configuration) { downloadDigiSelection(configuration, device.id); setExported(exportKey) } }} exported={exported === exportKey} canExport={!!configuration} />
            : kitProblem ? buildPanel : <MemberGate action="build firmware" next={device.id + '/configuration'}>{buildPanel}</MemberGate>}</div>
        </div>
      </div>
    </div>
  )
}

function Hero({ device, children, embedded = false }: { device: DeviceProfile; children?: ReactNode; embedded?: boolean }) {
  const Heading = embedded ? 'h2' : 'h1'
  return (
    <header className={'device-hero is-' + device.status}>
      <div className="device-hero-media"><div className="device-hero-art" role="img" aria-label={deviceTitle(device)}><DeviceImage device={device} /></div><PhotoCredit device={device} /></div>
      <div className="device-hero-copy">
        <p className="page-kicker">MODWERK / {device.name.toUpperCase()}</p>
        <Heading>{device.name}{device.variants && <span className="device-variants"> {device.variants.join(' · ')}</span>}</Heading>
        <p>{device.summary}</p>
        <div className="device-hero-meta"><span className={'device-status is-' + device.status}>{STATUS_LABELS[device.status]}</span></div>
        {children}
      </div>
    </header>
  )
}

// Where a machine stands on the way to the Octatrack's stack (docs/MACHINE_RECIPE.md): the road after the first mod.
// The machines whose unit page reads them over a Modwerk base's link (ModelCyclesUnit.tsx): linked from the ladder, beta.
const UNIT_ROUTES: Partial<Record<string, string>> = { 'model-cycles': MC_UNIT_ROUTE, 'analog-rytm-mkii': RYTM_UNIT_ROUTE, 'digitakt-ii': DT2_UNIT_ROUTE }
function StackLadder({ device }: { device: DeviceProfile }) {
  const betaUi = hasBetaUi(useCommunity().session), unitRoute = betaUi ? UNIT_ROUTES[device.id] : undefined // as EmptyMachine's
  const zoom = device.id === 'zoom-ms-70cdr'
  const guide = zoom ? 'ZOOM_MULTISTOMP.md#ms-70cdr-stack-progress' : 'MACHINE_RECIPE.md'
  return <details className="configuration-section device-stack">
    <summary>Road to the Octatrack’s stack <span className="subtle">{unitRoute && <><a href={'#' + unitRoute}>Your {device.name}</a> · </>}{MACHINE_STACK.filter(piece => device.stack[piece.id] === 'done').length} of {MACHINE_STACK.length} done</span></summary>
    <ol className="device-ladder">{MACHINE_STACK.map((piece, index) => { const state = device.stack[piece.id]; return <li key={piece.id} className={'is-' + state}><span className="device-ladder-marker">{state === 'done' ? <Icon name="check" size={14} /> : index + 1}</span><span><strong>{piece.title}</strong><small>{piece.description}</small></span><span className={'device-step-state is-' + state}>{STEP_LABELS[state]}</span></li> })}</ol>
    <p className="device-start-links"><a href={issueRepository() + '/blob/main/docs/' + guide} target="_blank" rel="noreferrer">{zoom ? 'Read the roadmap' : 'Read the recipe'} ↗</a></p>
  </details>
}

// Machines without mods: the library page becomes an invitation to open the first one.
export function EmptyMachine({ device, machinePicker, embedded = false }: { device: DeviceProfile; machinePicker?: ReactNode; embedded?: boolean }) {
  // hasBetaUi, not useBetaUi: that context is the Octatrack base path's, open to everyone since its release.
  const repository = issueRepository(), mobile = useMobileWorkspace(), betaUi = hasBetaUi(useCommunity().session)
  const page = FAMILY_PAGE[device.family], ready = readyForMods(device), steps = deviceSteps(device)
  const preview = coreBuildPreviewOpen(device.id, betaUi) && !!device.sdk
  return (
    <div className="device-page">
      {machinePicker && <div className="discovery-tools">{machinePicker}</div>}
      <Hero device={device} embedded={embedded}><div className="device-hero-actions">{preview && <a className="button button-primary" href={deviceHref(device.id, 'configuration')}><Icon name="sliders" size={16} />{mobile ? 'Open configuration' : 'Open local build preview'}</a>}{betaUi && UNIT_ROUTES[device.id] && <a className="button button-quiet" href={'#' + UNIT_ROUTES[device.id]}><Icon name="grid" size={16} />Your {device.name}</a>}<a className={'button ' + (preview ? 'button-quiet' : 'button-primary')} href={developHref(device.id)}><Icon name="plus" size={16} />{ready ? 'Build the first mod' : 'Help unlock'}</a></div></Hero>
      <section className="device-invite"><h2>Be the first to mod the {device.name}</h2><p>{page.invite} {ready ? DEVELOP_PITCH : page.unlock}</p></section>
      <section className="configuration-section" aria-labelledby="ladder-title">
        <div className="section-title"><h2 id="ladder-title">Road to the first mod</h2><span className="subtle">{stepsDone(device)} of {steps.length} done</span></div>
        <ol className="device-ladder">{steps.map((step, index) => { const state = device.steps[step.id] ?? 'open'; return <li key={step.id} className={'is-' + state}><span className="device-ladder-marker">{state === 'done' ? <Icon name="check" size={14} /> : index + 1}</span><span><strong>{step.title}</strong><small>{step.description}</small></span><span className={'device-step-state is-' + state}>{STEP_LABELS[state]}</span></li> })}</ol>
      </section>
      <StackLadder device={device} />
      {device.research?.length ? <section className="configuration-section" aria-labelledby="research-title"><div className="section-title"><h2 id="research-title">Public research</h2><span className="subtle">Credit to its authors</span></div><ul className="device-research">{device.research.map(item => <li key={item.url}><a href={item.url} target="_blank" rel="noreferrer"><strong>{item.label}</strong><Icon name="arrow" size={13} /></a><p>{item.note}</p></li>)}</ul></section> : null}
      <section className="configuration-section" aria-labelledby="start-title"><div className="section-title"><h2 id="start-title">How to start</h2></div>
        <ol className="device-start">
          {page.start(device.id).map(([title, text]) => <li key={title}><strong>{title}</strong><p>{text}</p></li>)}
        </ol>
        <p className="device-start-links"><a href={repository + '/blob/main/docs/ADD_A_MACHINE.md'} target="_blank" rel="noreferrer">Open a device PR ↗</a> · <a href="#forum">Discuss in the forum</a></p>
      </section>
      <aside className="risk-note"><strong>{page.risk[0]}</strong><p>{page.risk[1]}</p></aside>
    </div>
  )
}
