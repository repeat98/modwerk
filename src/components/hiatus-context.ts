import { createContext, useContext } from 'react'

/** In the old interface, browsing and backups remain available throughout the hiatus. */
export const HiatusContext = createContext(false)
export const useHiatus = () => useContext(HiatusContext)
