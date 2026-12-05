// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)

import { USB_AUDIO_MODULE } from '../config/usb-audio'
import { MODULE_DOCUMENTS } from './documents'
import type { ModuleDocument } from './module-contract'
import type { ModuleStatistics } from '../community/module-statistics'
import { measuredActiveCpu, measuredFrameCost, measuredStackedCpuLimit } from './octatrack-resource-measurements'

const HIGH = { tier: 'high', badge: 'Studio' } as const
const HEAVY = { tier: 'heavy', badge: 'Studio' } as const

export type ModuleCaution = (typeof HIGH | typeof HEAVY) & { detail: string }

export function classifyCpuCaution(document: ModuleDocument): ModuleCaution | undefined {
  const active = measuredActiveCpu(document)
  const stacked = measuredStackedCpuLimit(document)
  const price = document.resources.cpuPrice
  const curve = measuredFrameCost(document)
  const frameShare = Math.max(active?.delta ?? 0, price?.value ?? 0, curve?.first ?? 0)
  if (frameShare < 10 && !stacked) return

  const reading = active && active.delta === frameShare
    ? frameShare + ' percentage points of audio-frame load added with ' + active.workload + '.'
    : curve && curve.first === frameShare
      ? frameShare + ' percentage points of audio-frame load for the first copy and ' + curve.each + ' for each further one in the hardware instance test.'
      : price?.measure === 'machine-render'
      ? 'The release budgets ' + frameShare + '% of an audio frame per playing track.'
      : price && frameShare + ' percentage points of audio-frame load in the hardware price test.'
  const detail = [reading, stacked?.detail].filter(Boolean).join(' ')
  return { ...(frameShare >= 30 ? HEAVY : HIGH), detail }
}

/** Use the published version's CPU evidence for both the card and detail page. */
export const MODULE_CAUTIONS: Readonly<Record<string, ModuleCaution>> = Object.fromEntries(MODULE_DOCUMENTS.flatMap(document => {
  const caution = classifyCpuCaution(document)
  return caution ? [[document.id, caution] as const] : []
}))

export const moduleCaution = (id: string): ModuleCaution | undefined => MODULE_CAUTIONS[id]

export type ModuleStage = { stage: 'live' | 'studio'; badge: 'Live' | 'Studio'; detail: string }

/** The Octatrack modules the owner picked for Live (5 December 2026): his call, not a rule, so an update keeps it. Change this
 * list only on the owner's word. */
export const LIVE_MODULE_IDS: readonly string[] = [
  'airwindows-chorus', 'apply-scene', 'arp-key-locks', 'bbd', 'butter-fingers', 'cc-map', 'dejavu', 'direct-jump-kyoti',
  'euclid', 'lofi2', 'mackity', 'midi-scenes', 'midiverb', 'miniverb', 'mute-modes', 'playmodes', 'previewvol',
  'recorder-loop-fix', 'repitch', 'resonator', 'ring-sc', 'scope', 'seq', 'sidechain-compressor', 'slow-lfo', 'tapeecho',
  'tapehead', 'tiempos', 'track-solo', 'tuner', 'vibrato',
]

/** Where a module belongs: Live when the owner picked it and no confirmed bug is open (unavailable figures fail closed), with
 * its CPU reading when it has one; otherwise Studio when its CPU evidence flags it, and USB Audio (owner, 26 November 2026).
 * Otherwise no badge. */
export function moduleStage(id: string, statistics?: ModuleStatistics): ModuleStage | undefined {
  const caution = MODULE_CAUTIONS[id]
  if (LIVE_MODULE_IDS.includes(id) && statistics?.confirmedIssues === 0) return { stage: 'live', badge: 'Live', detail: ['Ready to play live: picked for the stage by Modwerk’s maintainer, with no open confirmed bug.', caution?.detail].filter(Boolean).join(' ') }
  if (caution) return { stage: 'studio', badge: 'Studio', detail: 'For the studio, not for live. ' + caution.detail }
  if (id === USB_AUDIO_MODULE) return { stage: 'studio', badge: 'Studio', detail: 'For the studio, not for live. Its stream adds load while a computer records from the Octatrack or plays into it.' }
}

/** The library's Live filter: what carries the Live badge, by the same rule. */
export const isLiveModule = (id: string, statistics?: ModuleStatistics) => moduleStage(id, statistics)?.stage === 'live'
