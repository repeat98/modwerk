// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { libraryClassification, type ModuleCategory } from './library-classification.ts'
import { MODULE_DOCUMENTS } from './documents.ts'
import { moduleReleasedAt } from './module-releases.ts'
import sdkCatalog from '../../sdk/catalog.json' with { type: 'json' }
import { DISPLAY_AUTHORS, displayName, type ModuleContributor } from './module-authors.ts'

// These Digitakt II ports use the Octatrack byline. List them explicitly since
// unrelated modules on different machines can share an id. Ownership stays in the manifest.
const digitaktIIPorts = new Set([
  'airwindows-chorus', 'fet76', 'flanger', 'fuzzbox', 'lofi2', 'mackity', 'midiverb',
  'phaser', 'transient', 'tuned-comb', 'vca160', 'verberation', 'vibrato',
])
export const PORT_AUTHORS: Readonly<Record<string, Required<ModuleContributor>>> = {
  ...DISPLAY_AUTHORS,
  ...Object.fromEntries(MODULE_DOCUMENTS.filter(doc => digitaktIIPorts.has(doc.id)).map(({ id, author }) => {
    const { github, name } = DISPLAY_AUTHORS[id] ?? author
    return ['digitakt-ii-' + id, { github, name: displayName(github, name) }]
  })),
}

export const CATALOG_SOURCE = {
  repository: 'https://github.com/repeat98/octamad',
  revision: 'b8deefc88b2c3e5f3c6158e364eb741df1924e1d',
  branch: 'codex/dsp-dynload',
} as const

export { LIBRARY_CATEGORIES, LIBRARY_CATEGORY_LABELS, type ModuleCategory } from './library-classification.ts'
// Standalone firmware replaces the whole OS, so it is chosen on its own rather than combined with other mods.
export const STANDALONE_NOTE = 'Complete custom firmware that replaces the whole OS. Use one at a time: it never combines with other mods.'
// When each module first entered the catalog, kept through version updates for the Recently added sort.
export const MODULE_ADDED_AT: Readonly<Record<string, string>> = Object.fromEntries(sdkCatalog.modules.map(item => [item.id, item.addedAt]))
export type FirmwareModule = {
  id: string
  key: string
  name: string
  category: ModuleCategory
  type: string
  description: string
  detail: string
  author: string
  authorName: string
  authorUrl: string
  contributors?: readonly ModuleContributor[]
  sourcePath: string
  fxId?: number
  version: string
  addedAt: string
  updatedAt?: string
}

export const MODULES: readonly FirmwareModule[] = MODULE_DOCUMENTS.map(document => {
  const [category, type] = libraryClassification('octatrack', document)
  return {
    id: document.id, key: document.key, name: document.name, category, type,
    description:document.presentation.summary,detail:document.compatibility.location,
    author:document.author.github,authorName:DISPLAY_AUTHORS[document.id]?.name??displayName(document.author.github,document.author.name),authorUrl:'https://github.com/'+(DISPLAY_AUTHORS[document.id]?.github??document.author.github),
    contributors:document.author.contributors,
    sourcePath:'sdk/octatrack/modules/'+document.id+'/manifest.py',version:document.version,addedAt:MODULE_ADDED_AT[document.id],updatedAt:moduleReleasedAt(document.id,document.version),fxId:document.compatibility.effectId??undefined,
  }
})

// DSP code that stock code reaches through hooks, with no effect ID or chooser row.
export const HOOKED_DSP_IDS: readonly string[] = ['output-matrix']
// Every module with an effect ID adds DSP code, paused ones included, and so does every hooked module.
export const DSP_EFFECT_IDS: readonly string[] = MODULES.filter(module => module.fxId !== undefined || HOOKED_DSP_IDS.includes(module.id)).map(module => module.id)

export function getModuleSource(module: FirmwareModule): string {
  const source = MODULE_DOCUMENTS.find(document => document.id === module.id)?.source
  return source ? source.repository + '/tree/' + source.revision + '/' + source.path : CATALOG_SOURCE.repository + '/tree/' + CATALOG_SOURCE.revision + '/modules/' + module.id
}

// Removed from the library for good (owner, 12 November 2026). A saved configuration, version pin or backup that still
// names one loses it quietly when it is read, instead of becoming unreadable.
export const REMOVED_MODULE_IDS: readonly string[] = ['spectrum', 'modulation', 'character']
export function withoutRemovedModules(ids: readonly string[]): string[] { return ids.filter(id => !REMOVED_MODULE_IDS.includes(id)) }

export function resolveSelection(ids: readonly string[]): FirmwareModule[] {
  const unknown = ids.filter((id) => !MODULES.some((module) => module.id === id))
  if (unknown.length) throw new Error('Unknown module: ' + unknown.join(', '))
  const selected = new Set(ids)
  return MODULES.filter((module) => selected.has(module.id))
}
