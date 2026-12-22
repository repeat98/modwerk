// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { DIAGNOSTIC_LOG_MACHINES, type DiagnosticLogMachine } from './octatrack-diagnostics-contract'

/** The original, untagged log is the Octatrack's. Other instruments identify themselves on each report. */
export const STABILITY_MACHINES = ['octatrack', ...DIAGNOSTIC_LOG_MACHINES] as const
export type StabilityMachine = typeof STABILITY_MACHINES[number]
export const hasStability = (id: string): id is StabilityMachine => STABILITY_MACHINES.some(machine => machine === id)

/** The other logs restart at power-on and identify a set, not a published Octatrack base.
 * Each measurement has its own minimum batch. Missing or withheld measurements stay null.
 * CPU and DSP means are in tenths of a percent. Each completed log window covers five minutes. */
export interface MachineDay {
  start: string
  closed: boolean
  log: { windows: number; freezes: number; cpuMean: number | null; hot: number | null } | null
  timing: { windows: number; slow: number } | null
  /** Fresh, complete half-second meter pairs, only on the Digitakt II. */
  readings: { count: number; cpuMean: number; dspMean: number } | null
}
export interface MachineStability extends Pick<PublicStability, 'from' | 'to' | 'generatedAt' | 'through' | 'minSharers'> {
  machine: DiagnosticLogMachine
  daily: MachineDay[]
}
export type StabilityAnswer = PublicStability | MachineStability

/** The admin Stability view (#admin/stability, GET /api/admin/stability, server/stability.ts): how Modwerk Octatrack
 * units run, from the diagnostics members and guests chose to share. Anonymous aggregates only, published in batches,
 * built to be safe to show publicly later (docs/STATISTICS.md):
 * - The cron processes each finished UTC hour once and adds it to its day only when the day's waiting hours come from
 *   at least STABILITY_MIN_SHARERS counting members (verified, not suspended, not developers, admins or module
 *   authors and maintainers) who logged time; guests' reports add data but never count towards the five. So two
 *   answers in a row never differ by fewer than five people.
 * - A day is frozen once it closes and kept 30 days; withdrawn or expired reports do not change it afterwards.
 * - Base versions show per closed day only with five counting members, and a day's smallest shown base is hidden when
 *   fewer than five would be left outside the shown ones, so no figure can be subtracted from another.
 * - Reports from development builds (any base that is not a published version) and from developer accounts count
 *   nowhere. */
export const STABILITY_MIN_SHARERS = 5
/** diag.h's incident kinds that are real problems, in the order the view lists them. */
export const STABILITY_PROBLEMS = ['freeze', 'crash', 'stall'] as const
/** Incidents where the base's guards stepped in to protect the unit: load at 90 % or more, the frame guard skipping
 * tracks. Shown apart from problems. */
export const STABILITY_WARNINGS = ['hot', 'shed'] as const
export type StabilityProblem = typeof STABILITY_PROBLEMS[number]
export type StabilityWarning = typeof STABILITY_WARNINGS[number]
/** The same words as the admin Octatrack statistics (OctatrackAdmin.tsx imports them). */
export const STABILITY_PROBLEM_LABELS: Record<StabilityProblem | StabilityWarning, string> = { freeze: 'UI froze', crash: 'Crash', stall: 'DSP stall', hot: 'Load at 90% or more', shed: 'Frame guard skipped tracks' }
/** A unit log window whose longest gap between two audio frames is past this many µs had a dropout: a frame is 363 µs
 * and past about 515 µs the DSPs starve (sdk/machines/octatrack/elekloader/diag.h, struct diag_load). */
export const STABILITY_DROPOUT_GAP_US = 515
export const STABILITY_DAYS = 30
/** The width of the load histograms p95 is read from, per mille: a p95 is the upper edge of its bin (20 = 2 %). */
export const STABILITY_LOAD_BIN = 20
/** The view calls the figures paused when the last processed hour ended longer ago than this (normally about 1 h). */
export const STABILITY_PAUSED_MINUTES = 120

export type StabilityProblems = Record<StabilityProblem, number>
export type StabilityWarnings = Record<StabilityWarning, number>

/** One UTC day. Every field but `start` and `closed` is null until a batch of at least STABILITY_MIN_SHARERS counting
 * members is published for it. */
export interface StabilityDay {
  /** 'YYYY-MM-DD'. */
  start: string
  /** The day is over and frozen; an open day (today, or yesterday until its last hour is processed) grows by batches. */
  closed: boolean
  /** At least STABILITY_MIN_SHARERS counting members stand behind the day's shown batches. The answer never says
   * how many people share: no sharer count leaves the server. */
  shown: boolean
  /** Unit hours the units' own logs cover (connected or not). One decimal. */
  hours: number | null
  /** Incidents by kind, each log record counted once (by the hour the site first received it). */
  problems: StabilityProblems | null
  warnings: StabilityWarnings | null
  /** Load in per mille (1000 = 100 %) from the logs' 5-minute windows, weighted by time; p95 to STABILITY_LOAD_BIN.
   * DSP is the busier of the two cores in each window. */
  cpuMean: number | null
  cpuP95: number | null
  dspMean: number | null
  dspP95: number | null
  /** Closed days only: the mean over sharers of each one's share (0-1) of 5-minute windows with an audio dropout
   * (STABILITY_DROPOUT_GAP_US), so one unit cannot make a spike; null with fewer than five counting members with frame
   * timing (log version 2). */
  dropoutShare: number | null
}

/** One published base version, from its shown day cells (closed days only); every layout of a version counts together. */
export interface StabilityBase {
  version: string
  /** 'Base 0.8.3'. */
  label: string
  hours: number | null
  /** Per 100 logged unit hours, two decimals. */
  problemsPer100h: number | null
  warningsPer100h: number | null
}

export interface PublicStability {
  /** When the server built this answer (ISO). */
  generatedAt: string
  /** The end of the last processed hour (ISO), or null before the first one. */
  through: string | null
  minSharers: number
  /** The 30 UTC days covered, oldest and today. */
  from: string
  to: string
  /** The shown days added up, so they equal the sums of `daily`. No sharer count is published. */
  totals: {
    hours: number | null
    problems: StabilityProblems | null; problemsPer100h: number | null
    warnings: StabilityWarnings | null; warningsPer100h: number | null
  }
  /** STABILITY_DAYS days, oldest first, today last. */
  daily: StabilityDay[]
  /** Newest published version first; only versions with a shown cell. */
  bases: StabilityBase[]
}

/** Private share links to the Stability view (POST /api/admin/stability/shares, GET /api/stability/shared,
 * #stability-view/<secret>, docs/STATISTICS.md "Share links"). The secret is 32 random bytes as base64url; the server
 * keeps only its SHA-256 and shows it once, when the link is made. It travels in this header, never in a URL the server
 * sees: the page keeps it in the hash fragment. */
export const STABILITY_SHARE_HEADER = 'X-Stability-Share'
/** How long a new link stays valid, in days; 30 is offered first. */
export const STABILITY_SHARE_DAYS = [7, 30, 90] as const
export const STABILITY_SHARE_DEFAULT_DAYS = 30
export const STABILITY_SHARE_LABEL_MAX = 80
/** Links that may be active (not expired or withdrawn) at once. */
export const STABILITY_SHARES_ACTIVE_MAX = 50
/** The secret's form: 32 bytes as unpadded base64url. */
export const STABILITY_SHARE_TOKEN = /^[A-Za-z0-9_-]{43}$/
/** The viewer's answer for any link that does not open: unknown, expired and withdrawn alike. */
export const STABILITY_SHARE_GONE = 'This link has expired or was withdrawn.'
export type StabilityShareDays = typeof STABILITY_SHARE_DAYS[number]
export type StabilityShareStatus = 'active' | 'expired' | 'revoked'
/** A link in the admin list: never its secret. Times are ISO. */
export interface StabilityShare {
  id: string
  label: string
  createdAt: string
  expiresAt: string
  revokedAt: string | null
  lastViewedAt: string | null
  status: StabilityShareStatus
}
/** The answer to making a link: the only time its secret leaves the server. */
export interface StabilityShareCreated {
  id: string
  label: string
  createdAt: string
  expiresAt: string
  token: string
}
