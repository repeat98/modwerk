// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import type { BaseMachineId, BaseRelease } from '../components/base-releases'

/** The forum thread ids of the News page's posts (server/news-threads.ts creates them): letters, digits and dashes only,
 * as forum routes require, so a base release is named by its note's slug rather than its dotted version. */
export const newsMailThreadId = (campaignId: string) => 'news-mail-' + campaignId
export const newsBaseThreadId = (machine: BaseMachineId, release: BaseRelease) => 'news-base-' + machine + '-' + release.note
