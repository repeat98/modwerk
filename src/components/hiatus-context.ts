import { createContext, useContext } from 'react'

/** Outside the hiatus pages there is no note to link back to. Only a firmware pause limits the workspace. */
export const HiatusContext = createContext<'open' | 'paused' | null>(null)
export const useHiatus = () => useContext(HiatusContext) === 'paused'
