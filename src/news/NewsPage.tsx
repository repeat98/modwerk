import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { api, post } from '../community/api'
import { threadHref } from '../routing'
import { Icon } from '../components/Icon'
import { ForumAvatar } from '../community/ForumIdentity'
import { ForumTime } from '../community/ForumTime'
import { ForumPostBody } from '../community/ForumPostBody'
import { useCommunity } from '../community/context'
import { accountHref } from '../community/member-access'
import { issueRepository } from '../community/report-context'
import { markNewsSeen } from './news-unread'
import { NEWS_KINDS, newsFeed, type NewsItem, type NewsKind, type NewsResponse, type NewsThreadCounts } from './news-feed'
import './news-page.css'

const KIND: Record<NewsKind, string> = { mail: 'News mail', base: 'Base firmware', announcement: 'Announcement' }

/** The line above every post, as a feed names a post's community: Modwerk's mark, what the post is, which machine, and when. */
function Source({ item, detail }: { item: NewsItem; detail?: string }) {
  return <p className="news-source">
    <ForumAvatar username={null} official />
    <span className="news-source-text"><strong>{KIND[item.kind]}</strong>{detail && <> · {detail}</>}</span>
    <span aria-hidden="true">·</span>
    <ForumTime value={new Date(item.at).toISOString()} relative />
  </p>
}

type Discussion = { counts: NewsThreadCounts; signedIn: boolean; onLike: (threadId: string, liked: boolean) => void }
/** Under every post with a thread: like it, see how many did, and go to its comments. A visitor's heart leads to sign-in. */
function Footer({ item, discussion }: { item: NewsItem; discussion: Discussion | null }) {
  if (!item.threadId || !discussion) return null
  const { counts, signedIn, onLike } = discussion, thread = threadHref(item.threadId)
  const heart = <><Icon name="heart" size={15} /><span>{counts.likes}</span><span className="sr-only"> {counts.likes === 1 ? 'like' : 'likes'}</span></>
  return <div className="news-post-footer">
    {signedIn ? <button type="button" className="news-like" aria-pressed={counts.voted} aria-label={counts.voted ? 'Withdraw your like' : 'Like'} onClick={() => onLike(item.threadId!, !counts.voted)}>{heart}</button>
      : <a className="news-like" href={accountHref('login', 'news')} aria-label="Sign in to like">{heart}</a>}
    <a className="news-comments" href={thread}><Icon name="message" size={15} /><span>{counts.replies}</span><span className="sr-only"> {counts.replies === 1 ? 'comment' : 'comments'}</span></a>
    <a className="news-comment" href={threadHref(item.threadId, null, '?reply=1')}>Comment</a>
  </div>
}

/** The folded height of a mail (news-page.css .is-folded), in rem. */
const FOLD_REM = 22
/** A mail folds only when the fold hides more than its fade (news-page.css .is-folded::after), so it never hides only a closing line. */
const FADE_REM = 6
/** A news mail as it went out, folded to its first screen until opened. Whether it is long is measured, and measured
 * again when the body's size changes (pictures loading, the stylesheet arriving), so the toggle only shows when it hides something. */
function MailPost({ item, discussion }: { item: Extract<NewsItem, { kind: 'mail' }>; discussion: Discussion | null }) {
  const body = useRef<HTMLDivElement>(null), [long, setLong] = useState(false), [open, setOpen] = useState(false)
  useLayoutEffect(() => {
    const element = body.current
    if (!element) return
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize || '16')
    const measure = () => setLong(element.scrollHeight > (FOLD_REM + FADE_REM) * rem)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure); observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return <article className="news-post is-mail" aria-labelledby={item.id + '-title'}>
    <Source item={item} />
    <h2 id={item.id + '-title'}>{item.title}</h2>
    <div ref={body} id={item.id + '-body'} className={'news-mail-body' + (long && !open ? ' is-folded' : '')}><ForumPostBody body={item.body} sitePictures /></div>
    {long && <div className="news-post-actions"><button type="button" className="text-button" aria-expanded={open} aria-controls={item.id + '-body'} onClick={() => setOpen(value => !value)}>
      {open ? 'Show less' : 'Read more'}
    </button></div>}
    <Footer item={item} discussion={discussion} />
  </article>
}

const SHOWN_CHANGES = 3
function BasePost({ item, discussion }: { item: Extract<NewsItem, { kind: 'base' }>; discussion: Discussion | null }) {
  const { release } = item, [open, setOpen] = useState(false), repository = issueRepository()
  const changes = open ? release.changes : release.changes.slice(0, SHOWN_CHANGES), more = release.changes.length - SHOWN_CHANGES
  return <article className="news-post is-base" aria-labelledby={item.id + '-title'}>
    <Source item={item} detail={item.machineName} />
    <h2 id={item.id + '-title'}>{release.version && <span className="news-version">{release.version}</span>}{release.title}</h2>
    <dl className="news-changes" id={item.id + '-changes'}>{changes.map(change => <div key={change.area + change.detail}><dt>{change.area}</dt><dd>{change.detail}</dd></div>)}</dl>
    <div className="news-post-actions">
      {more > 0 && <button type="button" className="text-button" aria-expanded={open} aria-controls={item.id + '-changes'} onClick={() => setOpen(value => !value)}>{open ? 'Show less' : `${more} more ${more === 1 ? 'change' : 'changes'}`}</button>}
      <a className="text-button" href={repository + '/blob/main/changelog/' + release.note + '.md'}>{release.noteLabel ?? 'Release note'}<span className="sr-only"> for {release.version ?? release.title}</span></a>
    </div>
    <Footer item={item} discussion={discussion} />
  </article>
}

/** An announcement that is not a module's release: its title, its sentence and where it points. */
function AnnouncementPost({ item }: { item: Extract<NewsItem, { kind: 'announcement' }> }) {
  return <article className="news-post is-announcement" aria-labelledby={item.id + '-title'}>
    <Source item={item} />
    <h2 id={item.id + '-title'}>{item.href ? <a href={item.href}>{item.title}</a> : item.title}</h2>
    <p className="news-excerpt">{item.body}</p>

  </article>
}

/** #news: every news mail once it is queued, each machine's base firmware releases and the announcements that are not one module's release, one feed, newest first. */
export function NewsPage() {
  const { session } = useCommunity()
  const [news, setNews] = useState<NewsResponse | null>(null), [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [kind, setKind] = useState<NewsKind | 'all'>('all'), [threads, setThreads] = useState<Record<string, NewsThreadCounts>>({})
  // The member's own likes come with the feed, so it is read again when they sign in or out.
  const memberId = session.user?.id ?? ''
  useEffect(() => {
    let active = true
    api<NewsResponse>('/news').then(value => { if (active) { setNews(value); setThreads(value.threads ?? {}); setState('ready') } }, () => { if (active) setState('failed') })
    return () => { active = false }
  }, [memberId])
  const items = useMemo(() => newsFeed(news), [news])
  // Once the feed is on screen it counts as seen, comments included; the sidebar's dot goes out.
  useEffect(() => { if (state === 'ready') markNewsSeen() }, [state])
  /** Likes show at once and are sent as the forum's vote on the thread's opening post; a refused one is taken back. */
  function like(threadId: string, liked: boolean) {
    const before = threads[threadId] ?? { replies: 0, likes: 0, voted: false }
    setThreads(current => ({ ...current, [threadId]: { ...before, likes: Math.max(0, before.likes + (liked ? 1 : -1)), voted: liked } }))
    post('/forum/threads/' + threadId + '/vote', { enabled: liked }).catch(() => setThreads(current => ({ ...current, [threadId]: before })))
  }
  const discussion = (item: NewsItem): Discussion | null => item.threadId ? { counts: threads[item.threadId] ?? { replies: 0, likes: 0, voted: false }, signedIn: !!session.user?.verified, onLike: like } : null
  const shown = kind === 'all' ? items : items.filter(item => item.kind === kind)
  const empty = { all: 'Nothing here yet.', mail: 'No news mails yet.', base: 'No base firmware releases yet.', announcement: 'No announcements yet.' }[kind]
  const listed = state !== 'loading' || kind === 'base'
  return <div className="news-page">
    <header className="page-heading news-heading">
      <div>
        <h1>News</h1>
        <p>Every news mail, base firmware release and announcement, newest first.{' '}
          {session.user ? <a href="#account/notifications">Get the news mail</a> : <a href={accountHref('register', 'news')}>Get the news mail</a>}
        </p>
      </div>
      <div className="faq-machines news-filter" role="group" aria-label="Show">{NEWS_KINDS.map(item =>
        <button type="button" key={item.id} aria-pressed={item.id === kind} onClick={() => setKind(item.id)}>{item.label}</button>)}</div>
    </header>
    {!listed && <p className="news-status" role="status">Loading…</p>}
    {state === 'failed' && kind !== 'base' && <p className="news-status" role="status">News mails and announcements could not be loaded right now.{kind === 'all' && ' Base firmware releases are below.'}</p>}
    {listed && (shown.length ? <ol className="news-feed" aria-label="News">{shown.map(item => <li key={item.id}>
      {item.kind === 'mail' ? <MailPost item={item} discussion={discussion(item)} /> : item.kind === 'base' ? <BasePost item={item} discussion={discussion(item)} /> : <AnnouncementPost item={item} />}
    </li>)}</ol> : state !== 'failed' && <p className="news-status">{empty}</p>)}
  </div>
}
