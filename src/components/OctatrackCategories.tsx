// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import type { CSSProperties } from 'react'
import { assetUrl } from '../hosting.ts'
import { LIBRARY_CATEGORIES, LIBRARY_CATEGORY_LABELS, type ModuleCategory } from '../catalog/library-classification.ts'
import { CATEGORY_INKS } from '../catalog/module-sleeves.ts'
import { Icon } from './Icon'
import { BuildButton } from './LibraryTools'
import { DEVICES_BY_ID, deviceHref, deviceTitle } from '../devices/registry'

const DESCRIPTIONS: Record<ModuleCategory, string> = {
  effects: 'New FX for the FX slots.',
  machines: 'New engines for a track.',
  playback: 'Play, slice and edit samples.',
  sequencing: 'More from the sequencer.',
  modulation: 'LFOs and movement.',
  performance: 'For playing live.',
  'midi-usb': 'MIDI and audio over USB.',
  system: 'Routing, kits and the unit.',
  standalone: 'Takes over the unit until restart.',
}

// The Octatrack's machine page: one sleeve per category that has modules, biggest first, how many of each are in the
// set being edited, and a way to the full list.
export function OctatrackCategories({ modules, selected = [], buildHref }: { modules: readonly { id: string; name: string; category: ModuleCategory }[]; selected?: readonly string[]; buildHref?: string }) {
  const categories = LIBRARY_CATEGORIES.map(category => {
    const inCategory = modules.filter(module => module.category === category)
    return { category, names: inCategory.map(module => module.name), picked: inCategory.filter(module => selected.includes(module.id)).length }
  })
    .filter(item => item.names.length).sort((a, b) => b.names.length - a.names.length)
  return <div className="library-page octatrack-categories">
    <div className="page-heading"><div><h1>{deviceTitle(DEVICES_BY_ID.octatrack)}</h1><p>{modules.length} modules in {categories.length} categories. Pick what you want to change.</p></div>
      <div className="discovery-actions"><a className="button button-quiet" href="#library">Browse all modules <Icon name="arrow" size={15} /></a><BuildButton href={buildHref} label="Build firmware for Octatrack" /></div></div>
    <div className="category-grid">{categories.map(({ category, names, picked }) =>
      <a key={category} className={'category-card' + (picked ? ' has-selected' : '')} href={deviceHref('octatrack', category)} style={{ '--spot': CATEGORY_INKS[category] } as CSSProperties}>
        <span className="category-sleeve"><img src={assetUrl('category-sleeves/' + category + '-mono.svg')} alt="" decoding="async" /><img className="category-sleeve-ink" src={assetUrl('category-sleeves/' + category + '.svg')} alt="" decoding="async" />{picked > 0 && <span className="category-picked">{picked} selected</span>}</span>
        <span className="category-card-body">
          <strong><span className="card-kind-ink category-ink" aria-hidden="true" />{LIBRARY_CATEGORY_LABELS[category]}{category === 'machines' && <span className="module-stage-badge">Experimental</span>}<small>{names.length}</small></strong>
          <span>{DESCRIPTIONS[category]}</span>
        </span>
      </a>)}
    </div>
  </div>
}
