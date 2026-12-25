// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)

import { USB_AUDIO_MODULE } from '../config/usb-audio'
import { MODULE_DOCUMENTS, MODULE_DOCUMENTS_BY_ID } from './documents'
import type { ModuleDocument } from './module-contract'
import type { ModuleStatistics } from '../community/module-statistics'
import { gradeShortfall } from './module-stability'
import { currentCpuPrice, measuredActiveCpu, measuredFrameCost, measuredStackedCpuLimit } from './octatrack-resource-measurements'

const HIGH = { tier: 'high', badge: 'Studio' } as const
const HEAVY = { tier: 'heavy', badge: 'Studio' } as const

export type ModuleCaution = (typeof HIGH | typeof HEAVY) & { detail: string }

export function classifyCpuCaution(document: ModuleDocument): ModuleCaution | undefined {
  const active = measuredActiveCpu(document)
  const stacked = measuredStackedCpuLimit(document)
  const price = document.resources.cpuPrice
  const curve = measuredFrameCost(document)
  const first = curve ? Math.round((curve.first + curve.rest) * 10) / 10 : 0 // what its first copy takes, the cost at rest included
  const frameShare = Math.max(active?.delta ?? 0, price?.value ?? 0, first)
  if (frameShare < 10 && !stacked) return

  const reading = active && active.delta === frameShare
    ? frameShare + ' percentage points of audio-frame load added with ' + active.workload + '.'
    : curve && first === frameShare
      ? frameShare + ' percentage points of audio-frame load for the first copy' + (curve.rest > 0 ? ', ' + curve.rest + ' of them for the module itself,' : '') + ' and ' + curve.each + ' for each further one in the hardware instance test.'
      : price?.measure === 'machine-render'
      ? 'The release budgets ' + frameShare + '% of an audio frame per playing track.'
      : price && frameShare + ' percentage points of audio-frame load in the hardware price test.'
  const detail = [reading, stacked?.detail].filter(Boolean).join(' ')
  // 100 minus the 79.4 % stock took on the medium pattern before base 0.8.11 (69.5 % on it): kept as the Heavy line, so no label gets milder unasked.
  return { ...(frameShare >= 20.6 ? HEAVY : HIGH), detail }
}

/** Use the published version's CPU evidence for both the card and detail page. */
export const MODULE_CAUTIONS: Readonly<Record<string, ModuleCaution>> = Object.fromEntries(MODULE_DOCUMENTS.flatMap(document => {
  const caution = classifyCpuCaution(document)
  return caution ? [[document.id, caution] as const] : []
}))

export const moduleCaution = (id: string): ModuleCaution | undefined => MODULE_CAUTIONS[id]

/** Include USB Audio for its streaming load, even if its resting measurement is small. */
export const studioModules = (ids: readonly string[]) => ids.filter(id => id === USB_AUDIO_MODULE || moduleCaution(id))

// The stage id stays 'live' in code and data attributes; musicians read the badge as Stable (owner, 7 December 2026).
export type ModuleStage = { stage: 'live' | 'studio'; badge: 'Stable' | 'Studio'; detail: string }

/** What Live asks of a module (owner, 5 December 2026), all of it at once: a CPU price read on this version under the Studio
 * line, a hardware test of this version, and the "In regular use" grade (downloads, days since the first download and days
 * since the latest confirmed bug, with none open). A price and a hardware test hold for one version; time in use belongs to the
 * module, so an update does not wait again. Unavailable usage figures fail closed. `missing` lists what is not there yet. */
export function liveCheck(id: string, statistics: ModuleStatistics | undefined, now = Date.now()) {
  const document = MODULE_DOCUMENTS_BY_ID[id]
  const price = document && currentCpuPrice(document)
  const status = document?.tests.hardwareStatus
  const missing = [
    ...(price ? [] : ['a CPU reading of this version on a unit']),
    ...(status === 'reported' || status === 'verified' ? [] : ['a hardware test of this version']),
    ...gradeShortfall(statistics, 'in-use', now),
  ]
  return { price, missing }
}

/** Modules the owner marked Live by hand (5 December 2026), over the rule: Live without the rule's evidence and over a Studio
 * flag, which its reading then stays in. An open confirmed bug or missing usage figures still withhold it. Change this list only
 * on the owner's word. */
export const LIVE_PICKS: readonly string[] = [
  'airwindows-chorus', 'apply-scene', 'arp-key-locks', 'bbd', 'butter-fingers', 'cc-map', 'dejavu', 'direct-jump-kyoti',
  'euclid', 'lofi2', 'mackity', 'midi-scenes', 'midiverb', 'miniverb', 'mute-modes', 'playmodes', 'previewvol',
  'recorder-loop-fix', 'repitch', 'resonator', 'ring-sc', 'scope', 'seq', 'sidechain-compressor', 'slow-lfo', 'tapeecho',
  'tapehead', 'tiempos', 'track-solo', 'tuner', 'vibrato',
]

/** Where a module belongs: Live when the owner picked it (LIVE_PICKS); Studio when its CPU evidence flags it, and USB Audio
 * (owner, 26 November 2026); Live when liveCheck finds nothing missing. Otherwise no badge. */
export function moduleStage(id: string, statistics?: ModuleStatistics, now = Date.now()): ModuleStage | undefined {
  const caution = MODULE_CAUTIONS[id]
  if (LIVE_PICKS.includes(id) && statistics?.confirmedIssues === 0) return { stage: 'live', badge: 'Stable', detail: ['Ready to play live: picked for the stage by Modwerk’s maintainer, with no open confirmed bug.', caution?.detail].filter(Boolean).join(' ') }
  if (caution) return { stage: 'studio', badge: 'Studio', detail: 'For the studio, not for live. ' + caution.detail }
  if (id === USB_AUDIO_MODULE) return { stage: 'studio', badge: 'Studio', detail: 'For the studio, not for live. Its stream adds load while a computer records from the Octatrack or plays into it.' }
  const { price, missing } = liveCheck(id, statistics, now)
  if (price && !missing.length) return { stage: 'live', badge: 'Stable', detail: 'Ready to play live: ' + price.value + '% of an audio frame ' + (price.measure === 'machine-render' ? 'per playing track' : 'in the hardware price test') + ', tested on a unit, and in regular use with no open confirmed bug.' }
}

/** The library's Live filter: what carries the Live badge, by the same rule. */
export const isLiveModule = (id: string, statistics?: ModuleStatistics, now = Date.now()) => moduleStage(id, statistics, now)?.stage === 'live'
