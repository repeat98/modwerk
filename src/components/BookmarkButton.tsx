import { useState } from 'react'
import { holdBookmark, toggleBookmark, useBookmarks } from '../community/bookmarks'
import { useCommunity } from '../community/context'
import { LoginPromptDialog } from '../community/LoginPromptDialog'
import { countBookmarkPrompt } from '../community/usage'

export const BOOKMARK_PROMPT_TITLE = 'Sign in to bookmark modules'
export const BOOKMARK_PROMPT_MESSAGE = 'Bookmarks live on your free account, so the modules you keep are waiting on every device. This one is saved as soon as you are in.'

/** A ribbon hanging from the card's top-right edge: it shows while the pointer is over the card, and stays, in the
 * category's spot ink, once set. A visitor's press opens the sign-in prompt and holds the module until they are back. */
export function BookmarkButton({ id, name }: { id: string; name: string }) {
  const { session } = useCommunity()
  const on = useBookmarks().includes(id), [asking, setAsking] = useState(false)
  function press() {
    if (session.user?.verified) void toggleBookmark(id)
    else if (session.user) window.location.assign('#account')
    else setAsking(true)
  }
  return <>
    <button type="button" className="bookmark-toggle" aria-pressed={on} aria-label={on ? 'Remove ' + name + ' from bookmarks' : 'Bookmark ' + name} title={on ? 'Remove bookmark' : 'Bookmark'} onClick={press}>
      <svg className="bookmark-ribbon" width="18" height="26" viewBox="0 0 18 26" aria-hidden="true"><path d="M.5 0h17v24.5L9 19.2.5 24.5z" /></svg>
    </button>
    {asking && <LoginPromptDialog action={BOOKMARK_PROMPT_TITLE} message={BOOKMARK_PROMPT_MESSAGE} next={window.location.hash.slice(1) || 'library'} onClose={() => setAsking(false)}
      onAnswer={outcome => { countBookmarkPrompt(`prompt-${outcome}`); if (outcome === 'sign-in' || outcome === 'create-account') holdBookmark(outcome, id) }} />}
  </>
}
