// SPDX-License-Identifier: GPL-3.0-or-later
// The Modwerk base reserves the last 48 bytes of the core's Kit area for its project archive.
// See sdk/machines/digitakt-ii/README.md and core_kitdata_room().
const KIT_LIMIT = 143

/** The confirmed lower bound for the resolved modules, including each dependency once. */
export function dt2KitBudget<T extends { id: string; kitDataBytes?: number | null }>(mods: readonly T[]) {
  const packages = [...new Map(mods.map(mod => [mod.id, mod])).values()]
  const used = packages.reduce((total, mod) => total + (mod.kitDataBytes ?? 0), 0)
  const unknown = packages.some(mod => mod.kitDataBytes == null)
  return { packages, used, unknown, limit: KIT_LIMIT }
}

export function dt2KitProblem({ used, limit }: { used: number; limit: number }) {
  return used > limit ? 'Kit data exceeds the limit (' + used + ' / ' + limit + ' bytes). Remove a module to build.' : undefined
}
