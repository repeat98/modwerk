import { createContext, useContext } from 'react'

/** Only the firmware pause limits the workspace. The home page may still show the note. */
export const HiatusContext = createContext(false)
export const useHiatus = () => useContext(HiatusContext)
