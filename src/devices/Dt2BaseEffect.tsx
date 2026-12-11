// SPDX-License-Identifier: GPL-3.0-or-later
// A Digitakt II effect built into the base (dt2-base-effects.ts), in the library: its card and its page. It wears a
// module's card and page classes, so phones get the same layout, but it has nothing to add, bookmark, sync or support:
// musicians pick it on the unit. Its byline is the original author's, as on the Octatrack's page of the same effect,
// without contributors and without a cup.
import { useEffect, useRef } from 'react'
import { catalogNeighbors, type CatalogBrowse } from '../catalog/catalog-browse'
import { CatalogNavigation } from '../components/CatalogNavigation'
import { Icon } from '../components/Icon'
import { ModuleAuthors } from '../components/ModuleAuthors'
import { CardFacts } from '../components/ModuleCard'
import { ModuleSleeve } from '../components/ModulePreview'
import { ModuleResourceSummary } from '../components/ModuleResourceSummary'
import { hasBetaAccess } from '../community/beta-access'
import { useCommunity } from '../community/context'
import { issueRepository } from '../community/report-context'
import { assetUrl } from '../hosting'
import { moduleHref } from '../routing'
import { DT2_BLOCK_CYCLES, DT2_PRICE_CONTEXT,dt2DspShare, dt2EffectAvailability, dt2EffectControls, dt2EffectKeyLine, dt2EffectPrice, dt2EffectUsage, type Dt2BaseEffect, type Dt2EffectControl } from './dt2-base-effects'
import { DEVICES_BY_ID, deviceHref } from './registry'

const MACHINE = 'digitakt-ii'
const effectHref = (effect: Dt2BaseEffect) => deviceHref(MACHINE, 'module/' + effect.id)
const licenseUrl = (effect: Dt2BaseEffect) => issueRepository() + '/blob/main/sdk/effects/' + effect.id + '/LICENSE'

export function BaseEffectCard({ effect, onBrowse }: { effect: Dt2BaseEffect; onBrowse?: () => void }) {
  const href = effectHref(effect), price = dt2EffectPrice(effect)
  return <article className="module-card is-built-in" data-category={effect.category}>
    <a href={href} onClick={onBrowse} onAuxClick={onBrowse} className="module-cover" aria-label={'View ' + effect.title}><ModuleSleeve id={effect.id} card /><div className="hover-info"><span>{effect.summary}</span><strong>Explore effect <Icon name="arrow" size={15} /></strong></div></a>
    <div className="module-card-body">
      <div className="module-card-title">
        <div className="module-card-heading"><a href={href} onClick={onBrowse} onAuxClick={onBrowse}>{effect.title}</a></div>
        <span className="add-button is-blocked is-built-in" title={'Built into the base: pick ' + effect.listName + ' on the unit'}><Icon name="check" size={15} /><span>Built in</span></span>
      </div>
      <CardFacts name={effect.authorName} url={effect.authorUrl} category={effect.category} type={effect.type} place={effect.sendOnly ? 'Sends' : 'Tracks and sends'} />
      <div className="card-bottom"><div className="card-stats"><span className="card-stat" title={'Sound chip: ' + price.text + ' (' + price.status.toLowerCase() + ')'}>Sound chip {price.first}</span></div></div>
    </div>
  </article>
}

function ControlList({ controls, send }: { controls: Dt2EffectControl[]; send: boolean }) {
  return <dl className="control-docs">{controls.map(control => <div key={control.group + control.slot}>
    <dt>{control.name}<span>{control.start}</span></dt>
    <dd>{control.label} on knob {control.knob}{control.group === 'main' ? ' of the FX page' : ' of FX Setup'}{send && control.group === 'main' && (control.sendFixed ? '; fully wet on a send, no knob' : ', ' + control.sendKnob + ' on a send page')}. {control.range}.</dd>
  </div>)}</dl>
}

export function BaseEffectDetail({ effect, browse, onBackToResults }: { effect: Dt2BaseEffect; browse?: CatalogBrowse | null; onBackToResults?: () => void }) {
  const navigation = catalogNeighbors(browse, effect.key, hasBetaAccess(useCommunity().session))
  const backRef = useRef<HTMLAnchorElement>(null)
  // Esc goes back, as on a module's page, unless it is doing something else (typing, a dialog).
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open], [role=dialog], [aria-modal=true]')) return
      backRef.current?.click()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])
  const device = DEVICES_BY_ID[MACHINE], price = dt2EffectPrice(effect), controls = dt2EffectControls(effect)
  const main = controls.filter(control => control.group === 'main'), setup = controls.filter(control => control.group === 'setup')
  const availability = dt2EffectAvailability(effect), usage = dt2EffectUsage(effect)
  return <div className={'detail-page' + (navigation && navigation.total > 1 ? ' has-catalog-navigation' : '')}>
    {navigation && navigation.total > 1 && <CatalogNavigation navigation={navigation} />}
    <div className="module-page-actions">
      <div className="module-browse-context"><a ref={backRef} className="back-link" href={navigation?.backHref ?? deviceHref(MACHINE)} onClick={navigation ? onBackToResults : undefined}><Icon name="back" size={15} />{navigation ? navigation.backLabel : 'All ' + device.name + ' modules'}</a>{navigation && <span className="catalog-position" aria-label={'Module ' + navigation.position + ' of ' + navigation.total + ' results'}>{navigation.position} of {navigation.total}</span>}</div>
    </div>
    <section className="detail-hero detail-hero-with-resources" aria-labelledby="module-title">
      <ModuleSleeve id={effect.id} />
      <div className="detail-intro">
        <div className="detail-tags"><span className="pill">{effect.type}</span><span className="subtle">{effect.listName} · built into the base</span></div>
        <div className="detail-title"><h1 id="module-title">{effect.title}</h1><span className="module-compatibility-badge">Built in</span></div>
        <div className="module-creator"><ModuleAuthors name={effect.authorName} url={effect.authorUrl} by arrows /></div>
        <p className="detail-description">{effect.summary}</p>
        <div className="detail-notice"><p className="module-guide-note">{availability.join(' ')}</p></div>
      </div>
      <ModuleResourceSummary heading="Sound chip" indicators={[{
        id: 'dsp', label: 'Sound chip', value: price.first, status: price.status, score: effect.price.first, maximum: Math.round(DT2_BLOCK_CYCLES),
        fill: Math.min(100, dt2DspShare(effect.price.first)), valueText: price.text,
      }]} evidence={<>
        <h3>Sound chip price</h3>
        <p>{effect.price.first.toLocaleString('en')} cycles a block for the first {effect.sendOnly ? 'send' : 'track'}{effect.sendOnly ? '' : ', ' + effect.price.each.toLocaleString('en') + ' for each further one'}, of the {Math.round(DT2_BLOCK_CYCLES).toLocaleString('en')} a 32-sample block at 48 kHz gives the 1 GHz sound chip.</p>
        <p>{DT2_PRICE_CONTEXT}</p>
        {effect.price.provisional && <p>Provisional: {effect.price.note}</p>}
      </>} />
    </section>
    <div className="module-guide">
      <details className="module-disclosure controls-section" open>
        <summary><span>Controls & defaults<small>{controls.length} controls</small></span><Icon name="plus" size={16} /></summary>
        <div className="disclosure-content">
          <section className="detail-section"><h2>Main values</h2><ControlList controls={main} send /></section>
          {setup.length > 0 && <section className="detail-section"><h2>Setup values</h2><ControlList controls={setup} send={false} /></section>}
        </div>
      </details>
      <details className="module-disclosure">
        <summary><span>How to use it</span><Icon name="plus" size={16} /></summary>
        <div className="disclosure-content"><section className="detail-section module-access"><h2>Find it on your {device.name}</h2><ol>{usage.map(line => <li key={line}>{line}</li>)}</ol></section></div>
      </details>
      <details className="module-disclosure">
        <summary><span>About & credits</span><Icon name="plus" size={16} /></summary>
        <div className="disclosure-content">
          <aside className="info-panel"><h2>Effect information</h2><dl>
            <div><dt>Author</dt><dd><ModuleAuthors name={effect.authorName} url={effect.authorUrl} arrows /></dd></div>
            <div><dt>On the unit</dt><dd>{effect.listName} · {effect.tag}</dd></div>
            <div><dt>Also on the Octatrack</dt><dd><a href={moduleHref(effect.id)}>{effect.title}</a></dd></div>
            <div><dt>Licence</dt><dd><a href={licenseUrl(effect)} target="_blank" rel="noreferrer">{effect.license}</a></dd></div>
            <div><dt>Base</dt><dd>{availability[1]}</dd></div>
          </dl></aside>
        </div>
      </details>
    </div>
    {effect.screens.length > 0 && <section className="detail-section" aria-labelledby="effect-screens"><h2 id="effect-screens">On the unit</h2>
      <div className="media-gallery">{effect.screens.map(screen => {
        const url = assetUrl('base/' + screen.file)
        return <figure key={screen.show}><a href={url} target="_blank" rel="noreferrer"><img className="ot-ui-capture" src={url} alt={screen.alt} loading="lazy" /></a>
          <figcaption>{dt2EffectKeyLine(effect, screen.show)} {screen.caption}</figcaption></figure>
      })}</div>
    </section>}
    <p className="device-start-links">Something wrong with {effect.title} on the {device.name}? <a href={issueRepository() + '/issues/new?title=' + encodeURIComponent(effect.title + ' (' + device.name + ' base): ')} target="_blank" rel="noreferrer">Open an issue on GitHub ↗</a> · <a href={'#forum/new?category=modules&machine=' + MACHINE}>Discuss in the forum</a></p>
  </div>
}
