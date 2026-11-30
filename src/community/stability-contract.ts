// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)

/** The public Stability page (#stability, GET /api/stability, server/stability.ts): how Modwerk Octatrack units run,
 * from the diagnostics members and guests chose to share. Anonymous aggregates only: no report, account, guest, module
 * list, incident detail or development base ever leaves the server, and every figure worked out from shared reports
 * is null unless at least STABILITY_MIN_SHARERS distinct sharers stand behind that exact figure, and no figure can be
 * subtracted from another to recover a hidden one: the totals add up the shown days only, the hours carry only live
 * load, and a base is hidden too when fewer than STABILITY_MIN_SHARERS sharers would make up the rest. */
export const STABILITY_MIN_SHARERS = 5
/** diag.h's incident kinds that show a problem, in the order the page lists them. */
export const STABILITY_PROBLEMS = ['freeze', 'crash', 'stall', 'hot', 'shed'] as const
export type StabilityProblem = typeof STABILITY_PROBLEMS[number]
/** The same words as the admin Octatrack statistics (OctatrackAdmin.tsx imports them). */
export const STABILITY_PROBLEM_LABELS: Record<StabilityProblem, string> = { freeze: 'UI froze', crash: 'Crash', stall: 'DSP stall', hot: 'Load at 90% or more', shed: 'Frame guard skipped tracks' }
/** A unit log window whose longest gap between two audio frames is past this many µs had a dropout: a frame is 363 µs
 * and past about 515 µs the DSPs starve (sdk/machines/octatrack/elekloader/diag.h, struct diag_load). */
export const STABILITY_DROPOUT_GAP_US = 515
export const STABILITY_DAYS = 30
export const STABILITY_HOURS = 48
/** The width of the load histograms p95 is read from, per mille: a p95 is the upper edge of its bin (20 = 2 %). */
export const STABILITY_LOAD_BIN = 20
/** The client polls every 30 s while visible; the Worker works the answer out every 5 minutes (worker.ts cron) and the
 * GET works it out itself only when the stored one is older than this. */
export const STABILITY_STALE_MINUTES = 15

/** Incidents of each problem kind, deduplicated across a log's re-uploads. */
export type StabilityProblems = Record<StabilityProblem, number>

/** Load in per mille (1000 = 100 %), each null below the threshold or without readings. DSP is the busier of the two
 * cores (tracks 1-4 and tracks 5-8) in each reading. Both figures are read from 5-minute averages: a log window's mean,
 * or the mean of a live report's ten 30-second readings, so a spike shorter than that is smoothed out. Means are
 * weighted by time; p95 is the level 95 % of those 5-minute averages stayed at or under, to STABILITY_LOAD_BIN. */
export interface StabilityLoad { cpuMean: number | null; cpuP95: number | null; dspMean: number | null; dspP95: number | null }

/** One UTC hour of live `load` readings. Every field but `start` is null below the threshold. It holds no log record,
 * so no hour can be subtracted from a day: problems and dropouts are daily only. */
export interface StabilityHour extends StabilityLoad {
  /** A day 'YYYY-MM-DD', or an hour 'YYYY-MM-DDTHH:00:00Z'. The last bucket is the current, partial one. */
  start: string
  /** Distinct sharers behind any figure of this bucket: in an hour, those whose live readings it holds; in a day,
   * those whose log windows or incidents it holds (the load and dropouts can have fewer, each gated on its own). */
  sharers: number | null
  /** Unit hours: in a daily bucket the time the units' own logs cover (connected or not); in an hourly bucket the
   * time the site watched connected units' meters (the live `load` readings). One decimal. */
  hours: number | null
}

/** One UTC day. Every field but `start` is null below the threshold. */
export interface StabilityBucket extends StabilityHour {
  /** From the units' logs, placed at the time the site first received each record. */
  problems: StabilityProblems | null
  /** Share (0-1) of the logged 5-minute windows with an audio dropout (STABILITY_DROPOUT_GAP_US); null before log
   * version 2 or below the threshold. By the time the site first received each window, like `problems`. */
  dropoutShare: number | null
}

/** Site-wide sync counts for one UTC day. They carry no identifier at all, so they are shown without the threshold
 * and count every sync, shared diagnostics or not. */
export interface StabilitySyncDay { day: string; started: number; kept: number; failed: number; undone: number }

/** One published base version, or `other`: older bases from before versions and development builds, pooled so no
 * build can single out a developer. Hours and problems come from the shown days only, like the totals. When 1 to 4
 * sharers fall outside every shown base for a figure, that figure of the smallest shown base is null too, so the totals
 * minus the bases never single anyone out. Shown when at least one figure passes; the rest are null. */
export interface StabilityBase {
  version: string | 'other'
  /** 'Base 0.8.3', or 'Older or development bases'. */
  label: string
  /** Sharers whose latest report came from this base: how many run it now. */
  sharers: number | null
  /** Logged unit hours on this base, and its problems per 100 of them (two decimals). */
  hours: number | null
  problemsPer100h: number | null
  /** Sharers' syncs reported while running this base (every sync_failed counts, like the site-wide counts). */
  syncs: { started: number; kept: number; failed: number } | null
}

export interface PublicStability {
  /** When the server worked this out (ISO). */
  generatedAt: string
  minSharers: number
  /** The 30 UTC days covered, oldest and today. */
  from: string
  to: string
  /** The last 60 minutes of live `load` readings. */
  live: { sharersLastHour: number | null; loadLastHour: StabilityLoad | null }
  /** The shown days together (null days add nothing), so they equal the sums of `daily`; `sharers` counts each
   * sharer of the 30 days once. problemsPer100h: logged problems per 100 logged unit hours. */
  totals: { sharers: number | null; hours: number | null; problems: StabilityProblems | null; problemsPer100h: number | null }
  /** STABILITY_DAYS buckets, oldest first, today last. Load and hours from the units' logs. */
  daily: StabilityBucket[]
  /** STABILITY_HOURS buckets, oldest first, the current hour last. Load and hours from the live readings. */
  hourly: StabilityHour[]
  /** STABILITY_DAYS days, oldest first. */
  syncs: StabilitySyncDay[]
  /** Newest published version first, `other` last. */
  bases: StabilityBase[]
}
