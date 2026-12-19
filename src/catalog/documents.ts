// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import catalog from './module-documents.json' with { type: 'json' }
import { parseModuleDocument } from './module-contract.ts'
import { DISPLAY_AUTHORS, displayName, type ModuleContributor } from './module-authors.ts'
export const MODULE_DOCUMENTS = catalog.modules.map(parseModuleDocument)
export const MODULE_DOCUMENTS_BY_ID = Object.fromEntries(MODULE_DOCUMENTS.map(document=>[document.id,document]))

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
