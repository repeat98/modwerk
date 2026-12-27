import { useState } from 'react'
import { holdBookmark, toggleBookmark, useBookmarks } from '../community/bookmarks'
import { useCommunity } from '../community/context'
import { LoginPromptDialog } from '../community/LoginPromptDialog'
import { countBookmarkPrompt } from '../community/usage'

export const BOOKMARK_PROMPT_TITLE = 'Sign in to bookmark modules'
export const BOOKMARK_PROMPT_MESSAGE = 'Bookmarks live on your free account, so the modules you keep are waiting on every device. This one is saved as soon as you are in.'

/** Whether `id` is bookmarked, and the press that toggles it: a member's press saves at once, an unverified member's
 * opens their account, and a visitor's opens the sign-in prompt (`dialog`) and holds the module until they are back. */
export function useBookmarkToggle(id: string) {
  const { session } = useCommunity()
  const on = useBookmarks().includes(id), [asking, setAsking] = useState(false)
  function press() {
    if (session.user?.verified) void toggleBookmark(id)
    else if (session.user) window.location.assign('#account')
    else setAsking(true)
  }
  const dialog = asking && <LoginPromptDialog action={BOOKMARK_PROMPT_TITLE} message={BOOKMARK_PROMPT_MESSAGE} next={window.location.hash.slice(1) || 'library'} onClose={() => setAsking(false)}
    onAnswer={outcome => { countBookmarkPrompt(`prompt-${outcome}`); if (outcome === 'sign-in' || outcome === 'create-account') holdBookmark(outcome, id) }} />
  return { on, press, dialog }
}
