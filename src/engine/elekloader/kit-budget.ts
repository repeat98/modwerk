// SPDX-License-Identifier: GPL-3.0-or-later
// core_kitdata_room() reserves a three-byte header. The Digitakt II's 146 bytes already exclude the project
// archive. The Digitone II has 337 bytes before the header (base/digitone-ii-next, core-dt2/store.c).
export function kitLimit(machine: string) {
  if (machine === 'digitakt-ii') return 143
  if (machine === 'digitone-ii') return 334
  return undefined
}

/** The confirmed lower bound for the resolved modules, including each dependency once. */
export function kitBudget<T extends { id: string; kitDataBytes?: number | null }>(mods: readonly T[], limit: number) {
  const packages = [...new Map(mods.map(mod => [mod.id, mod])).values()]
  const used = packages.reduce((total, mod) => total + (mod.kitDataBytes ?? 0), 0)
  const unknown = packages.some(mod => mod.kitDataBytes == null)
  return { packages, used, unknown, limit }
}

export function kitCapacityProblem({ used, limit }: { used: number; limit: number }) {
  return used > limit ? 'Kit data exceeds the limit (' + used + ' / ' + limit + ' bytes). Remove a module to build.' : undefined
}
