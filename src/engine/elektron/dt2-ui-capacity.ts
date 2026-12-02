// SPDX-License-Identifier: GPL-3.0-or-later
// OS 1.17 core UI collections in sdk/machines/digitakt-ii/machine.json (Per-event subscriptions).
const uiTables = ['ev_tick', 'ev_draw', 'ev_key', 'ev_enc'] as const
const capacity = 4
const pointerBytes = 4

export function dt2UiCapacityProblems(device: string, version: string,
  widthOf: (table: string) => number | undefined,
  contributions: readonly { to: string; data: Uint8Array }[]): string[] {
  if (device !== 'digitakt-mk2' || version !== '1.17') return []
  const problems: string[] = []
  for (const table of uiTables) {
    const width = widthOf(table)
    if (width === undefined) continue
    if (width !== pointerBytes) {
      problems.push(`${table}: expected ${pointerBytes}-byte hook entries, got ${width}`)
      continue
    }
    const bytes = contributions.reduce((sum, item) => item.to === table ? sum + item.data.length : sum, 0)
    // The existing per-contribution alignment checks report malformed entries.
    if (bytes % pointerBytes === 0 && bytes / pointerBytes > capacity) {
      problems.push(`${table}: ${bytes / pointerBytes} entries exceed ${capacity}`)
    }
  }
  return problems
}
