import { createContext, useContext, useId, useRef, useState, type ReactNode, type Ref } from 'react'
// LAB: which card variant a preview column shows.
export const CardLab = createContext<string>('now')
import { isBetaModule } from '../catalog/availability'
import { moduleStage } from '../catalog/module-cautions'
import { refusesAdd, type AddBlock } from '../catalog/add-blocks'
import { moduleBuildPending } from '../catalog/build-support'
import { moduleHardwareEvidence } from '../catalog/module-evidence'
import { moduleStability, type ModuleStability } from '../catalog/module-stability'
import { LIBRARY_CATEGORY_LABELS, type FirmwareModule, type ModuleCategory } from '../catalog/modules'
import { downloadNote, downloadsIn, type ModuleStatistics } from '../community/module-statistics'
import { DownloadPeriodContext } from '../community/download-period'
import { moduleHref } from '../routing'
import { Icon } from './Icon'
import { ModulePreview } from './ModulePreview'
import { ModuleRelease } from './ModuleRelease'
import { comesWithBase, USB_AUDIO_MODULE } from '../config/usb-audio'
import { ModuleWorksCount } from '../community/ModuleWorksCount'
import { displayName, type ModuleContributor } from '../catalog/module-authors'
import { AddBlockChip, AddBlockPrompt } from './AddBlockPrompt'
import { useAddBlockPrompt } from './use-add-block-prompt'
import { useModuleAudioPreviews } from './audio-preview-context'
import { ModuleAudioCardCover } from './ModuleAudioPreview'
import { useSetWords } from '../community/beta-ui'
import { MODULE_COMPARE_ENABLED } from './module-compare'

export type ModuleCardProps = {
  module: FirmwareModule
  selected: boolean
  statistics?: ModuleStatistics
  viewedVersion?: string
  baseline: readonly string[] | null
  compared: boolean
  canCompare: boolean
  onToggle: () => void
  onCompare: () => void
  onBrowse?: () => void
  // What adding this module would do to the current configuration; undefined when it fits.
  block?: AddBlock
  onSwap?: (removeIds: readonly string[]) => void
}

export type AddConflict = { block: AddBlock; open: boolean; controls: string; onAsk: () => void }

export function AddButton({ name, selected, onToggle, configure = false, conflict, blocked, ref }: { name: string; selected: boolean; onToggle: () => void; configure?: boolean; conflict?: AddConflict; blocked?: AddBlock; ref?: Ref<HTMLButtonElement> }) {
  const w = useSetWords()
  // A module this member cannot load at all (usb-only) cannot be added; the reason stays readable on the button.
  if (blocked && !selected) return <button ref={ref} className="add-button is-blocked" disabled aria-label={name + ': ' + blocked.reason} title={blocked.detail}><Icon name="lock" size={15} /><span>{blocked.kind === 'limit' ? 'Full' : blocked.kind === 'paused' ? 'Paused' : 'USB only'}</span></button>
  // A conflicting add asks first instead of adding. It stays an enabled button so it can be reached by keyboard and touch.
  if (conflict && !selected) {
    const swappable = !!conflict.block.swapRemoveIds
    const label = name + ': ' + conflict.block.reason + '. ' + (swappable ? 'Choose to swap or add anyway.' : 'Choose how to add it.')
    return <button ref={ref} className="add-button is-conflict" aria-label={label} title={conflict.block.reason} aria-expanded={conflict.open} aria-controls={conflict.controls} onClick={conflict.onAsk}><Icon name="swap" size={15} /><span>{swappable ? 'Swap' : 'Review'}</span></button>
  }
  const label = configure && !selected ? 'Configure ' + name : (selected ? 'Remove ' : 'Add ') + name + (selected ? ' from ' : ' to ') + w.set
  return <button ref={ref} className={'add-button ' + (selected ? 'is-added' : '')} aria-label={label} title={label} aria-pressed={selected} onClick={onToggle}><Icon name={selected ? 'check' : configure ? 'sliders' : 'plus'} size={15} /><span>{selected ? 'Added' : configure ? 'Configure' : 'Add'}</span></button>
}

// Working reports, likes and downloads on one line, strongest signal first. An unavailable count shows a dash so a
// loaded zero stays distinct from a service that did not answer.
// Sorted by downloads over a period, the card counts that period, so the numbers read in the order shown.
export function CardStats({ statistics: stats, children }: { statistics?: ModuleStatistics; children?: ReactNode }) {
  const days = useContext(DownloadPeriodContext), downloads = downloadsIn(stats, days)
  // A loaded zero says nothing at a glance, so it is left out; with nothing to show the line goes too.
  if (stats && !stats.worksReports && !stats.likes && !downloads && !children) return null
  return <div className="card-stats">
    {stats?.worksReports !== 0 && <ModuleWorksCount count={stats?.worksReports} compact/>}
    {stats?.likes !== 0 && <span className="card-stat"><Icon name="heart" size={12} />{stats ? stats.likes.toLocaleString() : '—'}<span className="sr-only"> {stats?.likes === 1 ? 'like' : 'likes'}</span></span>}
    {downloads !== 0 && <span className="card-stat is-downloads" title={downloadNote(days, stats)}><Icon name="download" size={12} />{downloads === undefined ? '—' : downloads.toLocaleString()}<span className="sr-only"> {downloads === 1 ? 'download' : 'downloads'}{days ? ' in the last ' + days + ' days' : ''}</span></span>}
    {children}
  </div>
}

// The stability grade, explained on hover and to screen readers. Its colour and three-step meter follow the level; a
// confirmed bug shows a warning mark instead of the meter.
// It sits on the counters line as the meter alone; only a confirmed bug is spelled out.
export function CardProof({ stability, statistics, name, compared, canCompare, onCompare }: { stability: ModuleStability; statistics?: ModuleStatistics; name: string; compared: boolean; canCompare: boolean; onCompare: () => void }) {
  const waiting = statistics?.needsInfoIssues ?? 0, review = Math.max(0,(statistics?.unconfirmedIssues ?? 0) - waiting)
  const grade = { limited: 'Limited testing', pending: 'Build pending', 'in-use': 'In regular use', proven: 'Widely used', reported: stability.label }[stability.level]
  return <div className="card-proof" data-level={stability.level}>
    <span className="card-proof-grade" title={stability.label + '. ' + stability.detail}>{stability.level === 'reported' ? <Icon name="warn" size={12} /> : <span className="grade-meter" aria-hidden="true"><span /><span /><span /></span>}<span className={'card-proof-grade-label' + (stability.level === 'reported' ? '' : ' sr-only')}>{grade}</span><span className="sr-only">. {stability.detail}</span></span>
    {(review > 0 || waiting > 0) && <span className="card-proof-reports">
      {review > 0 && <span className="card-proof-count is-review" title={review.toLocaleString() + ' unconfirmed ' + (review === 1 ? 'report' : 'reports')}><Icon name="message" size={13} />{review.toLocaleString()}<span className="sr-only"> unconfirmed {review === 1 ? 'report' : 'reports'}</span></span>}
      {waiting > 0 && <span className="card-proof-count is-waiting" title={waiting.toLocaleString() + ' waiting for reporter details'}><Icon name="help" size={13} />{waiting.toLocaleString()}<span className="sr-only"> waiting for reporter details</span></span>}
    </span>}
    {MODULE_COMPARE_ENABLED && <label><input type="checkbox" checked={compared} disabled={!canCompare} onChange={onCompare} />Compare<span className="sr-only"> {name}</span></label>}
  </div>
}

// Live or Studio (module-cautions.ts moduleStage); the reason is in the badge's title and read out to screen readers.
export function StageBadge({ id, descriptionId, confirmedIssues }: { id: string; descriptionId?: string; confirmedIssues?: number }) {
  const stage = moduleStage(id, confirmedIssues)
  return stage ? <span id={descriptionId} className="module-stage-badge" data-stage={stage.stage} title={stage.detail}>{stage.badge}<span className="sr-only">. {stage.detail}</span></span> : null
}

// A card's text under the name, the same on every machine: who made it, then what it is (its category's ink before it)
// and where it lives on the unit, as two rows with one marker column.
export function CardFacts({ name, url, contributors = [], category, type, place }: { name: string; url: string; contributors?: readonly ModuleContributor[]; category: ModuleCategory; type: string; place?: string }) {
  const authors = [{ name, url }, ...contributors.map(contributor => ({ name: displayName(contributor.github, contributor.name), url: 'https://github.com/' + contributor.github }))]
  const label = LIBRARY_CATEGORY_LABELS[category]
  const lab = useContext(CardLab)
  if (lab !== 'now') return <>
    <p className="card-credit">by {authors.map((author, index) => <span key={author.url}>{index > 0 && ', '}<a href={author.url} target="_blank" rel="noreferrer">{author.name}</a></span>)}</p>
    <p className="card-fact" title={label + (place ? ' · lives on ' + place : '')}><span className="card-fact-mark" aria-hidden="true"><span className="card-kind-ink" /></span><span className="card-fact-text">{type !== label ? type : label}{place && ' · ' + place}</span></p>
  </>
  return <>
    <p className="card-credit">by {authors.map((author, index) => <span key={author.url}>{index > 0 && ', '}<a href={author.url} target="_blank" rel="noreferrer">{author.name}</a></span>)}</p>
    <p className="card-fact"><span className="card-fact-mark" aria-hidden="true"><span className="card-kind-ink" /></span>{label}{type !== label && ' · ' + type}</p>
    {place && <p className="card-fact" title={'Where it lives on the unit: ' + place}><span className="card-fact-mark" aria-hidden="true"><Icon name="pin" size={12} /></span><span className="sr-only">On the unit: </span>{place}</p>}
  </>
}

export function ModuleCard({ module, selected, statistics, viewedVersion, baseline, compared, canCompare, onToggle, onCompare, onBrowse, block, onSwap }: ModuleCardProps) {
  const { clips } = useModuleAudioPreviews(module.id)
  const [audioReady, setAudioReady] = useState(false)
  const pending = selected ? undefined : block
  const trigger = useRef<HTMLButtonElement>(null)
  const prompt = useAddBlockPrompt(pending, trigger)
  const cautionId = useId()
  const caution = moduleStage(module.id, statistics?.confirmedIssues)
  const preview = <ModulePreview id={module.id} card />
  return <article className={'module-card ' + (selected ? 'is-selected' : '')} data-category={module.category}>
    {clips[0] ? <ModuleAudioCardCover id={module.id} name={module.name} summary={module.description} href={moduleHref(module.id)} onBrowse={onBrowse} inert={prompt.open} prepare={audioReady} onPrepare={() => setAudioReady(true)} clip={clips[0]}>{preview}</ModuleAudioCardCover> : <a href={moduleHref(module.id)} onClick={onBrowse} onAuxClick={onBrowse} className="module-cover" aria-label={'View ' + module.name} inert={prompt.open}>
      {preview}
      <div className="hover-info"><span>{module.description}</span><strong>Explore module <Icon name="arrow" size={15} /></strong></div>
    </a>}
    <div className="module-card-body" inert={prompt.open}>
      <div className="module-card-title">
        <div className="module-card-heading"><a href={moduleHref(module.id)} aria-describedby={caution ? cautionId : undefined} onClick={onBrowse} onAuxClick={onBrowse}>{module.name}</a>{isBetaModule(module.id) && <span className="module-beta-badge">Beta</span>}<ModuleRelease module={module} viewedVersion={viewedVersion} baseline={baseline} /></div>
        <AddButton ref={trigger} name={module.name} selected={selected} onToggle={onToggle} configure={comesWithBase(module.id)} conflict={prompt.conflict && { block: prompt.conflict, open: prompt.open, controls: prompt.id, onAsk: prompt.toggle }} blocked={refusesAdd(pending) ? pending : undefined} />
      </div>
      <CardFacts name={module.authorName} url={module.authorUrl} contributors={module.contributors} category={module.category} type={module.type} place={module.detail} />
      {module.id === USB_AUDIO_MODULE && <span className="module-compatibility-badge module-card-compatibility"><Icon name="wave" size={12} />Outbox 8 compatible</span>}
      <div className="card-bottom">{pending && <AddBlockChip block={pending} />}{caution && <StageBadge id={module.id} descriptionId={cautionId} confirmedIssues={statistics?.confirmedIssues} />}<CardProof stability={moduleStability(statistics, { buildPending: moduleBuildPending(module.id), hardware: moduleHardwareEvidence(module.id) })} statistics={statistics} name={module.name} compared={compared} canCompare={canCompare} onCompare={onCompare} /><CardStats statistics={statistics} /></div>
    </div>
    {prompt.conflict && prompt.open && <AddBlockPrompt id={prompt.id} name={module.name} block={prompt.conflict} onCancel={prompt.close}
      onSwap={() => { onSwap?.(prompt.conflict?.swapRemoveIds ?? []); prompt.close() }} onAddAnyway={() => { onToggle(); prompt.close() }} />}
  </article>
}
