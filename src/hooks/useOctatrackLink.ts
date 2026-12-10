import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { rememberInventory, type Inventory } from '../config/inventory'
import type { LinkState, OctatrackLink } from '../engine/elekloader/octatrack-link'
import type { MissingModule } from '../engine/elekloader/upload-usb'
import type { UnitLink } from '../engine/unit-link'
import { unitConnected } from '../devices/sidebar-machine'

/** The site's one link to the Octatrack, or null where there is no USB workflow (phones, flag off). */
export const OctatrackLinkContext = createContext<OctatrackLink | null>(null)
const noSubscription = () => () => {}

const UNSUPPORTED: LinkState = { status: 'unsupported' }, unsupported = () => UNSUPPORTED
/** The link's state for one view (unsupported without a link): the Octatrack's, or any machine's (unit-link.ts). The link listens for the unit while any view is mounted. */
export function useOctatrackLink(link: UnitLink | null) {
  useEffect(() => link?.start(), [link])
  return useSyncExternalStore(link?.subscribe ?? noSubscription, link?.getState ?? unsupported, link?.getState ?? unsupported)
}

/** Whether a unit is on the link's other end (sidebar-machine's unitConnected); re-renders only when that changes. */
export function useUnitConnected(link?: UnitLink | null) {
  const connected = () => unitConnected(link?.getState())
  return useSyncExternalStore(link?.subscribe ?? noSubscription, connected, connected)
}

/** Whether an Octatrack with the Modwerk base is connected; re-renders only when that changes. `given` is for the provider's own component. */
export function useOctatrackBase(given?: OctatrackLink | null) {
  const fromContext = useContext(OctatrackLinkContext), link = given === undefined ? fromContext : given
  const connected = () => !!link?.getState().identity?.canSubmit
  return useSyncExternalStore(link?.subscribe ?? noSubscription, connected, connected) // server renders (tests, prerender) need a snapshot too
}

/** What the connected unit has on it, read again whenever its module set changes; undefined while unknown,
 * loading or disconnected. Re-renders only when the unit or its set changes, so the whole app can use it. */
export function useInventory(link?: OctatrackLink | null, read?: () => Promise<Inventory>) {
  const unitKey = () => { const state = link?.getState(); return state?.status === 'ready' && state.identity?.canSubmit ? state.identity.base + '|' + (state.active ?? '') : '' }
  const key = useSyncExternalStore(link?.subscribe ?? noSubscription, unitKey, unitKey)
  const [inventory, setInventory] = useState<{ key: string; value: Inventory }>()
  const [attempt, setAttempt] = useState(0)
  // The running set the shown modules were read under: the watcher below reads again whenever the unit's differs.
  const under = useRef<string>(undefined)
  // Unplugged: what was read is no longer the unit's, so a reconnect shows nothing until its own read lands.
  if (!key && inventory) setInventory(undefined)
  useEffect(() => {
    if (!key || !read) return
    let live = true, again: ReturnType<typeof setTimeout> | undefined
    // The running set is asked first, so a set that changes (or becomes readable) before the first poll reads again.
    // A read that couldn't ask just now (another tab, a moment of USB trouble) tries again; any other failure is final.
    void (link?.liveSet() ?? Promise.resolve(undefined)).then(async set => ({ set, value: await read() })).then(({ set, value }) => {
      rememberInventory(key.split('|')[0], value); if (live) { under.current = set; setInventory({ key, value }) }
    }, error => { if ((error as { retry?: boolean })?.retry) again = setTimeout(() => { if (live) setAttempt(n => n + 1) }, 2000); else console.error(error) })
    return () => { live = false; clearTimeout(again) }
  }, [key, link, read, attempt])
  // A module switched on or off on the unit itself (PROJECT > MODWERK > MODULES) changes what runs without a sync:
  // the identity of the running set is asked every 5 s while the unit is idle, and a change reads the modules again.
  useEffect(() => {
    if (!key || !link || !read) return
    let live = true
    const timer = setInterval(() => { void link.liveSet().then(now => { if (live && now && now !== under.current) { under.current = now; setAttempt(n => n + 1) } }) }, 5000)
    return () => { live = false; clearInterval(timer) }
  }, [key, link, read])
  return key && inventory?.key === key ? inventory.value : undefined
}

/** The modules the connected unit's project names that are not installed, read every 3 s while it is idle (a
 * project can be loaded on the unit at any time); [] while unknown. Re-renders only when the list changes. */
export function useMissing(link?: OctatrackLink | null) {
  const idle = () => { const state = link?.getState(); return state?.status === 'ready' && !!state.identity?.canSubmit }
  const live = useSyncExternalStore(link?.subscribe ?? noSubscription, idle, idle)
  const [missing, setMissing] = useState<MissingModule[]>([])
  useEffect(() => {
    if (!live || !link) return
    let on = true
    const read = () => void link.missing().then(list => { if (on && list) setMissing(old => JSON.stringify(old) === JSON.stringify(list) ? old : list) })
    read()
    const timer = setInterval(read, 3000)
    return () => { on = false; clearInterval(timer) }
  }, [live, link])
  return live ? missing : []
}
