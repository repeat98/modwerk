import { useBookmarkToggle } from './use-bookmark-toggle'

/** A ribbon hanging from the card's top-right edge: it shows while the pointer is over the card, and stays, in the
 * category's spot ink, once set. */
export function BookmarkButton({ id, name }: { id: string; name: string }) {
  const { on, press, dialog } = useBookmarkToggle(id)
  return <>
    <button type="button" className="bookmark-toggle" aria-pressed={on} aria-label={on ? 'Remove ' + name + ' from bookmarks' : 'Bookmark ' + name} title={on ? 'Remove bookmark' : 'Bookmark'} onClick={press}>
      <svg className="bookmark-ribbon" width="18" height="26" viewBox="0 0 18 26" aria-hidden="true"><path d="M.5 0h17v24.5L9 19.2.5 24.5z" /></svg>
    </button>
    {dialog}
  </>
}
