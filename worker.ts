// SPDX-License-Identifier: Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { cleanupPush, startPush } from './server/push'
import { sendMemberWelcomes } from './server/welcome-mail'
import { cleanupDeveloperAuth } from './server/developer-auth'
import { cleanupAccounts } from './server/accounts'
import { cleanupUsage } from './server/usage'
import { cleanupOctatrackDiagnostics } from './server/octatrack-diagnostics'
import { cleanupPresence } from './server/presence'
import { remindInactiveBetaTesters } from './server/beta-inactivity'
import { ensureModuleThreads } from './server/module-threads'
import { sendActivityDigests } from './server/activity-mail'
import { claimDeclaredModules } from './server/module-claims'
import { recordModuleMilestones } from './server/module-milestones'
import { sendNewsMail } from './server/news-mail'
import { PublishedInventoryUnavailable, syncModuleReleases } from './server/module-updates'
import { cleanupForumMedia } from './server/forum-media'
import { cleanupAudioPreviews } from './server/audio-previews'
import { cleanupRemoteSessions } from './server/remote-sessions'
import { syncAgentClaims } from './server/agent-board'
import { cleanupAgentSessions } from './server/agent-sessions'
import { dispatchMaintenance } from './server/maintenance-bot'
import { runStability } from './server/stability'
import { runMachineStability } from './server/machine-stability'
import { serveSite } from './server/site'
import type { Env } from './server/platform'
export { RemoteSessionRelay } from './server/remote-relay'


/** Runs every hourly task even when one fails, and names the failed task in Workers Logs. */
export async function runHourly(tasks: Record<string, () => Promise<unknown>>) {
  const results = await Promise.allSettled(Object.values(tasks).map(task => task()))
  const names = Object.keys(tasks), failed: string[] = []
  results.forEach((result, index) => {
    if (result.status !== 'rejected') return
    failed.push(names[index])
    console.error({ event: 'hourly_task_failed', task: names[index] })
  })
  return failed
}

export default {
  fetch(request: Request, env: Env, context?: { waitUntil(promise: Promise<unknown>): void }) { return serveSite(request, env, context) },
  scheduled(event: { cron: string }, env: Env, context: { waitUntil(promise: Promise<unknown>): void }) {
    if (!env.DB) return
    if (event.cron === '* * * * *') {
      startPush(env, context)
      context.waitUntil(sendNewsMail(env, env.DB)) // a queued campaign goes out in minutes, 20 a run (owner, 15 Oct 2026)
      return
    }
    if (event.cron === '*/5 * * * *') {
      context.waitUntil(sendMemberWelcomes(env, env.DB))
      context.waitUntil(dispatchMaintenance(env, env.DB).catch(() => console.error('Maintenance bot dispatch failed')))
      // Both backfills write batches on the same connection. Run them in order,
      // but let either cursor progress when the other needs to retry.
      context.waitUntil(runStability(env)
        .catch(() => console.error('Stability hour failed; the next run retries it'))
        .then(() => runMachineStability(env))
        .catch(() => console.error('Machine stability hour failed, retrying next run')))
      return
    }
    const db = env.DB
    // Claims come first so a milestone reaches a module published since the last run; each step's failure leaves the digest running.
    const activity = () => syncModuleReleases(env, db).catch(error => {
      console.error(error instanceof PublishedInventoryUnavailable
        ? 'Module release sync failed, retrying next hour: Error: Published module versions could not be checked.'
        : 'Module release sync failed, retrying next hour')
    })
      .then(() => claimDeclaredModules(db)).catch(() => { console.error('Declared module maintainers could not be claimed; retrying next hour') })
      .then(() => recordModuleMilestones(db)).catch(() => { console.error('Module milestones could not be checked; retrying next hour') })
      .then(() => sendActivityDigests(env, db))
    context.waitUntil(runHourly({
      'Octatrack diagnostics cleanup': () => cleanupOctatrackDiagnostics(db), 'remote session cleanup': () => cleanupRemoteSessions(db),
      'push cleanup': () => cleanupPush(db), 'usage cleanup': () => cleanupUsage(db), 'presence cleanup': () => cleanupPresence(db), 'account cleanup': () => cleanupAccounts(db),
      'developer auth cleanup': () => cleanupDeveloperAuth(db), 'beta inactivity': () => remindInactiveBetaTesters(env, db), 'module threads': () => ensureModuleThreads(db), 'activity digests': activity, 'forum media cleanup': () => cleanupForumMedia(env), 'audio preview cleanup': () => cleanupAudioPreviews(env), 'agent board': () => syncAgentClaims(env, db), 'agent session cleanup': () => cleanupAgentSessions(db),
    }))
  },
}
