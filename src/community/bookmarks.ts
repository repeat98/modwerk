import { useSyncExternalStore } from 'react'
import { MODULES } from '../catalog/modules'
import { DIGI_MODS } from '../devices/digi-mods'
import { ZOOM_EFFECTS } from '../devices/zoom-effects'
import { api } from './api'
import { countBookmarkPrompt } from './usage'
import { MODULE_STATISTICS_CHANGED } from './module-statistics'
import type { BookmarkClaim, BookmarksAnswer } from './bookmarks-contract'

/** A member's bookmarked modules, newest first, kept on their account (server/module-bookmarks.ts). Ids follow the
 * comparison's: an Octatrack module's own id, `<machine>-<id>` for every other machine. A visitor has none: pressing a
 * ribbon asks them to sign in, and the module they chose is held here until they are back, then saved. */
type State = { member: string | null; ids: string[] }
let state: State = { member: null, ids: [] }
const listeners = new Set<() => void>()
function set(next: State) { state = next; listeners.forEach(listener => listener()) }
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } }

const EMPTY: string[] = []
export function useBookmarks() { return useSyncExternalStore(subscribe, () => state.ids, () => EMPTY) }

/** Whether this browser has opened the Bookmarked page; until then its sidebar item wears a New badge. */
const SEEN_KEY = 'modwerk.bookmarks.seen'
export function bookmarksSeen() { try { return localStorage.getItem(SEEN_KEY) === '1' } catch { return true } }
export function markBookmarksSeen() { try { localStorage.setItem(SEEN_KEY, '1') } catch { /* the badge stays */ } }

/** The bookmark a visitor chose before following Sign in or Create account (no `id` from the Bookmarked page). */
export const PENDING_KEY = 'modwerk.bookmarks.pending'
const PENDING_DAYS = 7
type Pending = { id?: string; via: BookmarkClaim; at: number }
export function holdBookmark(via: BookmarkClaim, id?: string) {
  try { localStorage.setItem(PENDING_KEY, JSON.stringify({ id, via, at: Date.now() } satisfies Pending)) } catch { /* nothing held */ }
}
function takePending(): Pending | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null')
    localStorage.removeItem(PENDING_KEY)
    if (!value || typeof value !== 'object') return null
    const { id, via, at } = value as Partial<Pending>
    if ((via !== 'create-account' && via !== 'sign-in') || typeof at !== 'number' || Date.now() - at > PENDING_DAYS * 86400000) return null
    return { id: typeof id === 'string' ? id : undefined, via, at }
  } catch { return null }
}

/** Follows the session: loads a member's bookmarks, saves the one held from before signing in, and empties the list on
 * sign-out. `member` is the signed-in, verified member's id, or null. */
export async function syncBookmarks(member: string | null) {
  if (member === state.member) return
  set({ member, ids: [] })
  if (!member) return
  try {
    const pending = takePending()
    const answer = pending?.id ? await api<BookmarksAnswer>('/bookmarks/' + pending.id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ claim: pending.via }) })
      : await api<BookmarksAnswer>('/bookmarks' + (pending ? '?claim=' + pending.via : ''))
    if (state.member !== member) return
    set({ member, ids: answer.ids })
    if (pending?.id) window.dispatchEvent(new Event(MODULE_STATISTICS_CHANGED))
    if (pending) countBookmarkPrompt(answer.newAccount ? 'signup-completed' : 'sign-in-completed')
  } catch (error) { console.error(error) }
}

/** Adds or removes a member's bookmark at once, then keeps what the server answers; a refusal puts the list back. */
export async function toggleBookmark(id: string) {
  const { member, ids } = state
  if (!member) return
  const adding = !ids.includes(id)
  set({ member, ids: adding ? [id, ...ids] : ids.filter(item => item !== id) })
  try {
    const answer = await api<BookmarksAnswer>('/bookmarks/' + id, { method: adding ? 'PUT' : 'DELETE' })
    if (state.member === member) set({ member, ids: answer.ids })
    // A bookmark is a module's public count: the library and the module page read it again.
    window.dispatchEvent(new Event(MODULE_STATISTICS_CHANGED))
  } catch (error) {
    if (state.member === member) set({ member, ids })
    console.error(error)
  }
}

/** The bookmarks the library still lists; one whose module has left the catalogue is skipped, not removed. */
export function listedBookmarks(ids: readonly string[], visible: (id: string) => boolean): string[] {
  return ids.filter(id => MODULES.some(item => item.id === id) ? visible(id)
    : DIGI_MODS.some(item => item.device + '-' + item.id === id) || ZOOM_EFFECTS.some(item => item.machine + '-' + item.id === id))
}
