import { useEffect, useMemo, useState } from 'react'
import { apiUrl } from '../hosting'
import { Icon } from '../components/Icon'
import { ForumAvatar } from '../community/ForumIdentity'
import { ForumPostBody } from '../community/ForumPostBody'
import { useCommunity } from '../community/context'
import { accountHref } from '../community/member-access'
import { issueRepository } from '../community/report-context'
import { NEWS_KINDS, newsFeed, type NewsItem, type NewsKind, type NewsResponse } from './news-feed'
import './news-page.css'

const KIND: Record<NewsKind, string> = { mail: 'News mail', base: 'Base firmware', announcement: 'Announcement' }
const sameYear = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', timeZone: 'UTC' }), otherYear = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
/** "5 Dec", or with the year once it is not this year, as the forum dates its posts. */
function postDay(day: string, today = new Date()) {
  const date = new Date(day + 'T00:00:00Z')
  return (date.getUTCFullYear() === today.getUTCFullYear() ? sameYear : otherYear).format(date)
}

/** The line above every post, as a feed names a post's community: Modwerk's mark, what the post is, which machine, and when. */
function Source({ item, detail }: { item: NewsItem; detail?: string }) {
  return <p className="news-source">
    <ForumAvatar username={null} official />
    <span className="news-source-text"><strong>{KIND[item.kind]}</strong>{detail && <> · {detail}</>}</span>
    <span aria-hidden="true">·</span>
    <time dateTime={item.day}>{postDay(item.day)}</time>
  </p>
}

/** A mail longer than a short note folds to its first screen until opened; the limit is by text, so it does not depend on layout. */
const SHORT_MAIL = 600
/** A news mail as it went out, folded to its first screen until opened. */
function MailPost({ item }: { item: Extract<NewsItem, { kind: 'mail' }> }) {
  const long = item.body.length > SHORT_MAIL, [open, setOpen] = useState(false)
  return <article className="news-post is-mail" aria-labelledby={item.id + '-title'}>
    <Source item={item} />
    <h2 id={item.id + '-title'}>{item.title}</h2>
    <div id={item.id + '-body'} className={'news-mail-body' + (long && !open ? ' is-folded' : '')}><ForumPostBody body={item.body} sitePictures /></div>
    {long && <div className="news-post-actions"><button type="button" className="news-action" aria-expanded={open} aria-controls={item.id + '-body'} onClick={() => setOpen(value => !value)}>
      {open ? 'Show less' : 'Read more'}
    </button></div>}
  </article>
}

const SHOWN_CHANGES = 3
function BasePost({ item }: { item: Extract<NewsItem, { kind: 'base' }> }) {
  const { release } = item, [open, setOpen] = useState(false), repository = issueRepository()
  const changes = open ? release.changes : release.changes.slice(0, SHOWN_CHANGES), more = release.changes.length - SHOWN_CHANGES
  return <article className="news-post is-base" aria-labelledby={item.id + '-title'}>
    <Source item={item} detail={item.machineName} />
    <h2 id={item.id + '-title'}>{release.version && <span className="news-version">{release.version}</span>}{release.title}</h2>
    <dl className="news-changes" id={item.id + '-changes'}>{changes.map(change => <div key={change.area + change.detail}><dt>{change.area}</dt><dd>{change.detail}</dd></div>)}</dl>
    <div className="news-post-actions">
      {more > 0 && <button type="button" className="news-action" aria-expanded={open} aria-controls={item.id + '-changes'} onClick={() => setOpen(value => !value)}>{open ? 'Show less' : `${more} more ${more === 1 ? 'change' : 'changes'}`}</button>}
      <a className="news-action" href={repository + '/blob/main/changelog/' + release.note + '.md'}>{release.noteLabel ?? 'Release note'}<span className="sr-only"> for {release.version ?? release.title}</span></a>
    </div>
  </article>
}

/** An announcement that is not a module's release: its title, its sentence and where it points. */
function AnnouncementPost({ item }: { item: Extract<NewsItem, { kind: 'announcement' }> }) {
  return <article className="news-post is-announcement" aria-labelledby={item.id + '-title'}>
    <Source item={item} />
    <h2 id={item.id + '-title'}>{item.href ? <a href={item.href}>{item.title}</a> : item.title}</h2>
    <p className="news-excerpt">{item.body}</p>
    {item.href && <div className="news-post-actions"><a className="news-action" href={item.href}>Open<Icon name="arrow" size={13} /><span className="sr-only"> {item.title}</span></a></div>}
  </article>
}

/** #news: every news mail once it is queued, each machine's base firmware releases and the announcements that are not one module's release, one feed, newest first. */
export function NewsPage() {
  const { session } = useCommunity()
  const [news, setNews] = useState<NewsResponse | null>(null), [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [kind, setKind] = useState<NewsKind | 'all'>('all')
  useEffect(() => {
    let active = true
    fetch(apiUrl('/news'), { credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(result => result.ok ? result.json() as Promise<NewsResponse> : Promise.reject(new Error(String(result.status))))
      .then(value => { if (active) { setNews(value); setState('ready') } }, () => { if (active) setState('failed') })
    return () => { active = false }
  }, [])
  const items = useMemo(() => newsFeed(news), [news])
  const shown = kind === 'all' ? items : items.filter(item => item.kind === kind)
  const label = NEWS_KINDS.find(item => item.id === kind)!.label
  return <div className="news-page">
    <header className="news-heading">
      <div>
        <h1>News</h1>
        <p>Every news mail and base firmware release, newest first.{' '}
          {session.user ? <a href="#account/notifications">Get the news mail</a> : <a href={accountHref('register', 'news')}>Get the news mail</a>}
        </p>
      </div>
      <div className="faq-machines news-filter" role="group" aria-label="Show">{NEWS_KINDS.map(item =>
        <button type="button" key={item.id} aria-pressed={item.id === kind} onClick={() => setKind(item.id)}>{item.label}</button>)}</div>
    </header>
    {state === 'loading' && kind !== 'base' && <p className="news-status" role="status">Loading…</p>}
    {state === 'failed' && kind !== 'base' && <p className="news-status" role="status">News mails could not be loaded right now. Base firmware releases are below.</p>}
    {shown.length ? <ol className="news-feed" aria-label={kind === 'all' ? 'News' : label}>{shown.map(item => <li key={item.id}>
      {item.kind === 'mail' ? <MailPost item={item} /> : item.kind === 'base' ? <BasePost item={item} /> : <AnnouncementPost item={item} />}
    </li>)}</ol> : state !== 'loading' && <p className="news-status">{kind === 'all' ? 'Nothing here yet.' : `No ${label.toLowerCase()} yet.`}</p>}
  </div>
}
