// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
/** Download and bookmark counts (stored as `likes`, the metric's name before bookmarks replaced likes) that tell a module's maintainers it reached a milestone (server/module-milestones.ts). */
export const MILESTONE_METRICS = ['downloads', 'likes'] as const
export type MilestoneMetric = typeof MILESTONE_METRICS[number]
const FIXED: Record<MilestoneMetric, readonly number[]> = { downloads: [10, 50, 100, 250, 500, 1000], likes: [10, 25, 50, 100, 250, 500, 1000] }
/** Past the last fixed step, every further multiple of it counts: 2,000 downloads, 3,000 downloads, and so on. */
export function milestonesReached(metric: MilestoneMetric, count: number) {
  const fixed = FIXED[metric], step = fixed[fixed.length - 1], reached = fixed.filter(threshold => threshold <= count)
  for (let threshold = step * 2; threshold <= count; threshold += step) reached.push(threshold)
  return reached
}
/** The bell and email sentence for a stored `<metric>:<threshold>` excerpt. */
export function milestoneText(moduleName: string, excerpt: string | null) {
  const [metric, value] = (excerpt ?? '').split(':'), threshold = Number(value)
  if (!(MILESTONE_METRICS as readonly string[]).includes(metric) || !Number.isSafeInteger(threshold)) return `${moduleName} reached a milestone`
  return `${moduleName} reached ${threshold.toLocaleString('en-US')} ${metric === 'likes' ? 'bookmarks' : metric}`
}
