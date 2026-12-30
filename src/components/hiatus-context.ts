import { createContext, useContext } from 'react'

/** Outside the hiatus pages there is no note to link back to. Only a firmware pause limits the workspace. */
export const HiatusContext = createContext<'open' | 'paused' | null>(null)
export const useHiatus = () => useContext(HiatusContext) === 'paused'

export function useHiatusLinks(machine?: string) {
  if (useContext(HiatusContext) === null) return null
  return {
    note: { href: '#hiatus', label: 'Modwerk is on hiatus', icon: 'pause' },
    restore: { href: machine ? '#restore/' + machine : '#restore', label: 'Restore stock firmware', icon: 'restore' },
  } as const
}
