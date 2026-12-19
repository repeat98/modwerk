import { useEffect } from 'react'
import { holdBookmark } from '../community/bookmarks'
import { accountHref } from '../community/member-access'
import { countBookmarkPrompt } from '../community/usage'
import { Icon } from './Icon'

/** The Bookmarked page with nothing on it: for a visitor, the invitation to make an account (counted like the prompt
 * behind a card's ribbon); for a member, where the ribbon is. */
export function BookmarksEmpty({ member, libraryHref }: { member: boolean; libraryHref: string }) {
  useEffect(() => { if (!member) countBookmarkPrompt('page-shown') }, [member])
  const follow = (via: 'create-account' | 'sign-in') => () => { countBookmarkPrompt(`page-${via}`); holdBookmark(via) }
  return <section className="bookmarks-empty" aria-labelledby="bookmarks-empty-title">
    <div className="bookmarks-empty-art" aria-hidden="true">
      <span className="bookmarks-empty-card" /><span className="bookmarks-empty-card" />
      <span className="bookmarks-empty-card"><span className="bookmarks-empty-ribbon" /></span>
    </div>
    {member ? <>
      <h2 id="bookmarks-empty-title">Nothing bookmarked yet</h2>
      <p>Point at a module in the library and press the ribbon in its top corner. It waits here, on every device you sign in on.</p>
      <div className="bookmarks-empty-actions"><a className="button button-primary" href={libraryHref}>Browse the library <Icon name="arrow" size={15} /></a></div>
    </> : <>
      <h2 id="bookmarks-empty-title">Keep the modules you want to come back to</h2>
      <p>Bookmark modules from the library and find them here, on every device you sign in on. Bookmarks live on a free account.</p>
      <div className="bookmarks-empty-actions">
        <a className="button button-primary" href={accountHref('register', 'bookmarks')} onClick={follow('create-account')}>Create a free account</a>
        <a className="button button-quiet" href={accountHref('login', 'bookmarks')} onClick={follow('sign-in')}>Sign in</a>
      </div>
    </>}
  </section>
}
