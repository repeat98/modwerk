// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import type { CSSProperties } from 'react'
import { assetUrl } from '../hosting.ts'
import { LIBRARY_CATEGORIES, LIBRARY_CATEGORY_LABELS, type ModuleCategory } from '../catalog/library-classification.ts'
import { CATEGORY_INKS } from '../catalog/module-sleeves.ts'
import type { ModwerkModule } from '../catalog/module-contract-v3.ts'
import { Icon } from './Icon'
import { BackLink } from './BackLink'

const DESCRIPTIONS: Record<ModuleCategory, string> = {
  effects: 'New sounds for the FX slots: delays, reverbs, drive and more.',
  machines: 'New engines for a track: synths and sample machines.',
  playback: 'New ways to play, slice and edit samples.',
  sequencing: 'More from the sequencer: trigs, patterns, scales and recording.',
  modulation: 'LFOs and other movement for your parameters.',
  performance: 'Mutes, pads and gestures for playing live.',
  'midi-usb': 'MIDI control and audio over USB.',
  system: 'Routing, kits and parts, and how the unit behaves.',
  standalone: 'Whole programs that take over the unit until you restart it.',
}

// The Octatrack's machine page: one sleeve per category that has modules, biggest first, how many of each are in the
// set being edited, and a way to the full list.
export function OctatrackCategories({ modules, selected = [] }: { modules: readonly Pick<ModwerkModule, 'id' | 'name' | 'category'>[]; selected?: readonly string[] }) {
  const categories = LIBRARY_CATEGORIES.map(category => {
    const inCategory = modules.filter(module => module.category === category)
    return { category, names: inCategory.map(module => module.name), picked: inCategory.filter(module => selected.includes(module.id)).length }
  })
    .filter(item => item.names.length).sort((a, b) => b.names.length - a.names.length)
  return <div className="library-page octatrack-categories">
    <BackLink href="#overview">All machines</BackLink>
    <div className="page-heading"><div><h1>Octatrack modules</h1><p>{modules.length} modules in {categories.length} categories. Pick what you want to change.</p></div>
      <a className="button button-quiet" href="#library">Browse all modules <Icon name="arrow" size={15} /></a></div>
    <div className="category-grid">{categories.map(({ category, names, picked }) =>
      <a key={category} className={'category-card' + (picked ? ' has-selected' : '')} href={'#' + category} style={{ '--spot': CATEGORY_INKS[category] } as CSSProperties}>
        <span className="category-sleeve"><img src={assetUrl('category-sleeves/' + category + '.svg')} alt="" decoding="async" />{picked > 0 && <span className="category-picked">{picked} selected</span>}</span>
        <span className="category-card-body">
          <strong><span className="card-kind-ink category-ink" aria-hidden="true" />{LIBRARY_CATEGORY_LABELS[category]}<small>{names.length}</small></strong>
          <span>{DESCRIPTIONS[category]}</span>
          <small className="category-examples">{names.slice(0, 3).join(' · ')}{names.length > 3 ? ' …' : ''}</small>
        </span>
      </a>)}
    </div>
  </div>
}
