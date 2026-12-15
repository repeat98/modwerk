// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useSyncExternalStore } from 'react'
import { diagnosticPreference, subscribeDiagnosticPreference, type DiagnosticPreference } from './octatrack-diagnostics'
import { BASE_GUIDE_STEPS, DIAGNOSTIC_INVITATION_PLACEMENTS, DIAGNOSTICS_INVITATION_VERSION, DT2_BASE_GUIDE_STEPS } from './octatrack-diagnostics-contract'
import { browserRequestsPrivacy } from './usage'

/** Whether the install guide has a diagnostics step to show: a signed-in member who doesn't share under the current
 * consent version, where sharing is possible. While the choice is still being read, it is shown. */
export const diagnosticsStepNeeded = (state: DiagnosticPreference, privacy = browserRequestsPrivacy()) =>
  !!state.accountId && !state.enabled && (!state.ready || state.available) && !privacy
export function useDiagnosticsStepNeeded() {
  return diagnosticsStepNeeded(useSyncExternalStore(subscribeDiagnosticPreference,diagnosticPreference,diagnosticPreference))
}

/** Diagnostics can be offered: sharing isn't on already, and is possible here. */
export const askForDiagnostics = (preference: DiagnosticPreference, privacy: boolean) => preference.available && !preference.enabled && !privacy
/** A tester without a live choice (none yet, or the last one is over 90 days old) shares nothing until asked again.
 * A consent under an earlier text version is a live choice and keeps sharing (owner, 14 Nov 2026).
 * One who turned sharing off under the current version made that choice; it isn't asked here. */
export const diagnosticsLapsed = (preference: DiagnosticPreference, memberId: string, privacy: boolean) =>
  preference.accountId === memberId && preference.ready && !preference.hasChoice && askForDiagnostics(preference, privacy)

const invitationKey = (memberId: string) => `modwerk.diagnostics.invitation:${DIAGNOSTICS_INVITATION_VERSION}:${memberId}`
/** Whether this member answered the invitation under the current consent version in this browser (Not now or closed,
 * anywhere it is asked: the first connection, the install guide, the lapsed-consent offer), so it isn't asked again by itself. */
export function invitationAnswered(memberId: string) { try { return localStorage.getItem(invitationKey(memberId)) === 'dismissed' } catch { return false } }
export function rememberInvitationAnswer(memberId: string) { try { localStorage.setItem(invitationKey(memberId), 'dismissed') } catch { /* still answered for this visit */ } }

export type StepRow = {day:string;event:string;detail:string;count:number}
/** The last 30 days of the base install guide's steps and the invitation's answers, summed over the days. */
export function stepTotals(rows: StepRow[]) {
  const total = (event: string, detail?: string) => rows.filter(row => row.event === event && (detail === undefined || row.detail === detail)).reduce((sum, row) => sum + row.count, 0)
  const byDetail = (event: string) => [...new Set(rows.filter(row => row.event === event).map(row => row.detail))].sort().map(detail => ({detail, count: total(event, detail)}))
  const failures = byDetail('base_install_failed')
  // The guide's steps in the order a run meets them (BASE_GUIDE_STEPS); a failed sync's reasons, most first.
  const guideSteps = BASE_GUIDE_STEPS.map(step => ({step, count: total('base_guide_step', step)})).filter(row => row.count)
  const dt2GuideSteps = DT2_BASE_GUIDE_STEPS.map(step => ({step, count: total('dt2_base_guide_step', step)})).filter(row => row.count)
  const syncFailures = byDetail('usb_sync_failed_reason').sort((a, b) => b.count - a.count)
  const invitations = DIAGNOSTIC_INVITATION_PLACEMENTS.map(placement => {
    const shown = total('diagnostics_invite_shown', placement), shared = total('diagnostics_invite_shared', placement)
    return {placement, shown, shared, notNow: total('diagnostics_invite_not_now', placement), rate: shown ? Math.round(shared / shown * 100) : null}
  })
  return {funnel: (['base_guide_opened','base_file_downloaded','base_first_connection','base_usb_update_done'] as const).map(event => ({event, count: total(event)})), failures, guideSteps, dt2GuideSteps, syncFailures, invitations}
}
