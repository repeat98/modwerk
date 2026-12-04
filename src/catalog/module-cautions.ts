// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)

import { USB_AUDIO_MODULE } from '../config/usb-audio'
import { MODULE_DOCUMENTS, MODULE_DOCUMENTS_BY_ID } from './documents'
import type { ModuleDocument } from './module-contract'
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

/** Where a module belongs (owner, 4 December 2026): Studio when its CPU evidence flags it, and USB Audio (owner, 26 November
 * 2026); Live when this version's price was read and stays under the flag, and no confirmed bug is open on it. No reading,
 * no badge. */
export function moduleStage(id: string, confirmedIssues = 0): ModuleStage | undefined {
  const caution = MODULE_CAUTIONS[id]
  if (caution) return { stage: 'studio', badge: 'Studio', detail: 'For the studio, not for live. ' + caution.detail }
  if (id === USB_AUDIO_MODULE) return { stage: 'studio', badge: 'Studio', detail: 'For the studio, not for live. Its stream adds load while a computer records from the Octatrack or plays into it.' }
  const price = MODULE_DOCUMENTS_BY_ID[id]?.resources.cpuPrice
  if (price && !confirmedIssues) return { stage: 'live', badge: 'Live', detail: 'Light enough to play live: ' + price.value + '% of an audio frame ' + (price.measure === 'machine-render' ? 'per playing track.' : 'in the hardware price test.') }
}

/** The library's Live filter: what carries the Live badge, by the same rule. */
export const isLiveModule = (id: string, confirmedIssues = 0) => moduleStage(id, confirmedIssues)?.stage === 'live'
