import type { BaseMachineId, BaseRelease } from '../components/base-releases'

/** The forum thread ids of the News page's posts (server/news-threads.ts creates them): letters, digits and dashes only,
 * as forum routes require, so a base release is named by its note's slug rather than its dotted version. */
export const newsMailThreadId = (campaignId: string) => 'news-mail-' + campaignId
export const newsBaseThreadId = (machine: BaseMachineId, release: BaseRelease) => 'news-base-' + machine + '-' + release.note
