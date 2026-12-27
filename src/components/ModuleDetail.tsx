import type { CatalogBrowse } from '../catalog/catalog-browse'
import { isBetaModule } from '../catalog/availability'
import { liveCheck, moduleCaution, moduleStage } from '../catalog/module-cautions'
import type { ModuleStatistics } from '../community/module-statistics'
import { usbLagNote } from '../catalog/usb-only'
import { assetUrl } from '../hosting'
import { useState } from 'react'
import { ModuleControls } from './ModuleControls'
import { IssueReport } from '../community/IssueReport'
import { ModulePauseAdmin } from '../community/ModulePauses'
import { useCommunity } from '../community/context'
import type { FirmwareModule } from '../catalog/modules'
import type { AddBlock } from '../catalog/add-blocks'
import { getModuleSource } from '../catalog/modules'
import { DETAILS } from '../catalog/details'
import { Icon } from './Icon'
import { CpuLabel } from './OctatrackCpu'
import { ModuleAudioDetailPreview } from './ModuleAudioPreview'
import { ModuleResources } from './ModuleResources'
import { ModuleResourceIndicators } from './ModuleResourceIndicators'
import { MODULE_DOCUMENTS_BY_ID } from '../catalog/documents'
import { ModuleDetailLayout } from './ModuleDetailLayout'
import { ModuleAuthors } from './ModuleAuthors'
import { ownerCredit } from '../catalog/module-authors'
import { UsbAudioConfigurator } from './UsbAudioConfigurator'
import { ModuleVideo } from './ModuleVideo'
import { MODULE_VIDEO_SECTION, MODULE_VIDEOS } from '../catalog/module-videos'
import { USB_AUDIO_MIDI_CREDITS } from './credits'
import { USB_AUDIO_PACKAGED, USB_AUDIO_MODULE, usbAudioPreset, type UsbAudioConfiguration } from '../config/usb-audio'

export function ModuleDetail({ module, statistics, selected, onToggle, addBlock, onSwap, browse, onBackToResults, usbAudio, configurationName, configurationId, onConfigureUsbAudio, modal }: { statistics?: ModuleStatistics; modal?: boolean; browse?: CatalogBrowse | null; onBackToResults?: () => void; module: FirmwareModule; selected: boolean; onToggle: () => void; addBlock?: AddBlock; onSwap?: (removeIds: readonly string[]) => void; usbAudio?: UsbAudioConfiguration; configurationName?: string; configurationId?: string; onConfigureUsbAudio?: (value: UsbAudioConfiguration | undefined) => void }) {
  const previewKey = configurationId + JSON.stringify(usbAudio)
  const [usbDraft, setUsbDraft] = useState<{ key: string; value: UsbAudioConfiguration }>({ key: previewKey, value: usbAudio ?? usbAudioPreset('outbox') })
  const draft = usbDraft.key === previewKey ? usbDraft.value : usbAudio ?? usbAudioPreset('outbox')
  const details = DETAILS[module.id]
  const moduleDocument = MODULE_DOCUMENTS_BY_ID[module.id]
  const admin = useCommunity().session.admin
  // Live, or what it still lacks (module-cautions.ts liveCheck); a Studio module says so in its caution instead. A picked Live
  // module the CPU figures flag carries its reading in the Live note, so it shows no Studio caution beside it.
  const stage = moduleStage(module.id, statistics)
  const live = stage?.stage === 'live' ? <><strong>Stable.</strong> {stage.detail} <CpuLabel id={module.id}/></>
    : !stage ? <><strong>Early.</strong> Stable also needs {liveCheck(module.id, statistics).missing.join('; ')}.</> : null
  const caution = stage?.stage === 'live' ? undefined : moduleCaution(module.id)
  const externalGuide = moduleDocument.presentation.externalGuide
  return <ModuleDetailLayout modal={modal} browse={browse} onBackToResults={onBackToResults} id={module.id} title={module.name} family={module.type} detail={module.detail}
    titleBadge={isBetaModule(module.id) ? 'Beta' : module.id === USB_AUDIO_MODULE && !USB_AUDIO_PACKAGED ? 'Outbox 8 compatible' : undefined}
    guideLink={externalGuide && { url: externalGuide.url, label: 'Full guide', title: externalGuide.note + ' ' + externalGuide.detail }}
    configureTarget={module.id === USB_AUDIO_MODULE && !USB_AUDIO_PACKAGED && onConfigureUsbAudio ? 'usb-setup' : undefined}
    author={module.authorName} authorUrl={module.authorUrl} contributors={module.contributors} description={module.description}
    selected={selected} onToggle={onToggle} addBlock={addBlock} onSwap={onSwap} backHref="#library" backLabel="All modules"
    preview={<ModuleAudioDetailPreview id={module.id} name={module.name}/>} resources={<ModuleResourceIndicators id={module.id} usbLayout={module.id === USB_AUDIO_MODULE && !USB_AUDIO_PACKAGED && onConfigureUsbAudio ? draft.layout : undefined} />}
    notice={(stage || live || moduleDocument.build || externalGuide || admin) && <>
      {caution && <p className="module-caution" data-tier={caution.tier}><Icon name="warn" size={18} /><span><strong>{caution.badge}.</strong> <CpuLabel id={module.id}/> {caution.tier === 'heavy' ? 'Try one at a time and resample the result.' : 'Leaves less CPU for other machines and effects.'} {caution.detail}</span></p>}
      {module.id === USB_AUDIO_MODULE && <p className="module-caution" data-tier="high"><Icon name="warn" size={18}/><span><strong>Streaming USB Audio leaves less CPU for other modules.</strong> If a machine won’t load, close the audio stream in your DAW and try again.</span></p>}
      {live && <p className="module-guide-note module-live-note">{live}</p>}
      {moduleDocument.build && <p className="service-note" role="status">{moduleDocument.build.reason}</p>}
      {externalGuide && <p className="module-guide-note">{externalGuide.note} {externalGuide.detail}</p>}
      <ModulePauseAdmin id={module.id} name={module.name}/>
    </>}
    videoTarget={MODULE_VIDEOS[module.id] ? MODULE_VIDEO_SECTION : undefined}
    overviewIntro={<><ModuleVideo id={module.id} authorName={module.authorName} />{module.id === USB_AUDIO_MODULE && (USB_AUDIO_PACKAGED
      ? <section className="detail-section"><h2>USB Audio settings</h2><p>New installs send the stereo Main mix to your computer on USB channels 1–2. After syncing, open PROJ → MODWERK → SETTINGS → USB AUDIO on the Octatrack. Choose your layout and stem tap there. For Outbox 8, map its outputs to USB pairs 1–4 in Elektron’s app, then select each pair’s source on the Octatrack.</p><p>INPUTS, which plays audio from the computer into the Octatrack, ran on macOS with 0.4.0 and runs on Windows 11 with 0.4.1, which Windows needs; Windows 10 and macOS have not been tried with 0.4.1 yet. If Windows shows an error for the Octatrack, set INPUTS to OFF, unplug the Octatrack and restart Windows; if the error stays, show hidden devices in Device Manager and uninstall the Octatrack entries.</p></section>
      : onConfigureUsbAudio && <UsbAudioConfigurator key={previewKey} draft={draft} onDraftChange={value => setUsbDraft({ key: previewKey, value })} configuration={usbAudio} selected={selected} configurationName={configurationName} onConfigure={onConfigureUsbAudio} />)}</>}
    guide={<>
      <details className="module-disclosure">
        <summary><span>About & credits</span><Icon name="plus" size={16} /></summary>
        <div className="disclosure-content">
          <div className="overview-grid">
            <section className="detail-section"><h2>About this module</h2><p>{details.overview}</p><ul className="feature-list">{details.highlights.map(item => <li key={item}><Icon name="check" size={15} />{item}</li>)}</ul></section>
            <aside className="info-panel"><h2>Module information</h2><dl><div><dt>{module.contributors?.length ? 'Authors' : 'Author'}</dt><dd><ModuleAuthors name={module.authorName} url={module.authorUrl} contributors={module.contributors} arrows/></dd></div><div><dt>Location</dt><dd>{module.detail}</dd></div><div><dt>Base firmware</dt><dd>OS 1.40C</dd></div><div><dt>Module version</dt><dd>{module.version}</dd></div>{usbLagNote(module.id) && <div><dt>USB package</dt><dd>{usbLagNote(module.id)}</dd></div>}<div><dt>Licence</dt><dd><a href={assetUrl('licenses/THIRD_PARTY_NOTICES.html')} target="_blank" rel="noreferrer">{moduleDocument.license.spdx}</a></dd></div></dl><a className="source-link" href={getModuleSource(module)} target="_blank" rel="noreferrer">Module source <Icon name="arrow" size={14} /></a></aside>
          </div>
          <section className="detail-section"><h2>Credits</h2>{module.id === USB_AUDIO_MODULE ? <><p>The USB Audio 0.2 setup builds on these USB audio and MIDI contributions.</p><ul>{USB_AUDIO_MIDI_CREDITS.map(credit => <li key={credit.name}><strong>{credit.author}:</strong> {credit.description} <a href={credit.links[1].href} target="_blank" rel="noreferrer">Source &amp; credits ↗</a></li>)}</ul></> : <ul>{moduleDocument.author.credits.map(credit => <li key={credit}>{ownerCredit(credit)}</li>)}</ul>}</section>
        </div>
      </details>
      <ModuleControls id={module.id} />
      <ModuleResources id={module.id} />
    </>}
    issueReport={openRequest => <IssueReport id={module.id} author={module.author} openRequest={openRequest} />}
  />
}
