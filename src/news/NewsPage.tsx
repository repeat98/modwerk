import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { apiUrl } from '../hosting'
import { Icon, type IconName } from '../components/Icon'
import { ReleaseChanges } from '../components/BaseChangelog'
import { ForumPostBody } from '../community/ForumPostBody'
import { useCommunity } from '../community/context'
import { accountHref } from '../community/member-access'
import { NEWS_KINDS, newsFeed, newsMonths, type NewsItem, type NewsKind, type NewsResponse } from './news-feed'
import '../components/base-page.css'
import './news-page.css'

const formatDay = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const KIND: Record<NewsKind, { icon: IconName; label: string }> = { mail: { icon: 'mail', label: 'News mail' }, base: { icon: 'shield', label: 'Base firmware' }, announcement: { icon: 'bell', label: 'Announcement' } }

function EntryMeta({ item }: { item: NewsItem }) {
  const kind = KIND[item.kind]
  return <p className="news-meta">
    <span className={'news-kind news-kind-' + item.kind}><Icon name={kind.icon} size={14} />{kind.label}{item.kind === 'base' && <> · {item.machineName}</>}</span>
    <time dateTime={item.day}>{formatDay.format(new Date(item.day + 'T00:00:00Z'))}</time>
  </p>
}

/** A news mail as it went out, folded to its first screen when it is long. */
function MailEntry({ item }: { item: Extract<NewsItem, { kind: 'mail' }> }) {
  const body = useRef<HTMLDivElement>(null), [long, setLong] = useState(false), [open, setOpen] = useState(false)
  useLayoutEffect(() => { const element = body.current; if (element) setLong(element.scrollHeight > element.clientHeight + 8) }, [])
  return <article className="news-entry news-entry-mail" aria-labelledby={item.id + '-title'}>
    <EntryMeta item={item} />
    <h3 id={item.id + '-title'}>{item.title}</h3>
    <div ref={body} id={item.id + '-body'} className={'news-mail-body' + (open ? '' : ' news-mail-folded')}><ForumPostBody body={item.body} sitePictures /></div>
    {long && <button type="button" className="text-button news-more" aria-expanded={open} aria-controls={item.id + '-body'} onClick={() => setOpen(value => !value)}>
      {open ? 'Show less' : 'Read the whole mail'}
    </button>}
  </article>
}

function BaseEntry({ item }: { item: Extract<NewsItem, { kind: 'base' }> }) {
  const count = item.release.changes.length
  return <article className="news-entry news-entry-base" aria-labelledby={item.id + '-title'}>
    <EntryMeta item={item} />
    <h3 id={item.id + '-title'}>{item.release.version && <span className="base-release-version">{item.release.version}</span>} {item.release.title}</h3>
    <details className="news-changes">
      <summary>{count === 1 ? 'What changed' : `What changed (${count})`}</summary>
      <ReleaseChanges release={item.release} />
    </details>
  </article>
}

function AnnouncementEntry({ item }: { item: Extract<NewsItem, { kind: 'announcement' }> }) {
  return <article className="news-entry news-entry-announcement" aria-labelledby={item.id + '-title'}>
    <EntryMeta item={item} />
    <h3 id={item.id + '-title'}>{item.title}</h3>
    <p className="news-announcement-body">{item.body}</p>
    {item.href && <a className="news-link" href={item.href}>Open <Icon name="arrow" size={14} /><span className="sr-only"> {item.title}</span></a>}
  </article>
}

/** #news: every news mail once it is queued, each machine's base firmware releases and public announcements, newest first. */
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
        <p>News mails, base firmware releases and announcements, newest first.{' '}
          {session.user ? <a href="#account/notifications">Get the news mail by email</a> : <a href={accountHref('register', 'news')}>Sign up to get the news mail</a>}
        </p>
      </div>
      <div className="faq-machines" role="group" aria-label="Show">{NEWS_KINDS.map(item =>
        <button type="button" key={item.id} aria-pressed={item.id === kind} onClick={() => setKind(item.id)}>{item.label}</button>)}</div>
    </header>
    {state === 'loading' && kind !== 'base' && <p className="news-status" role="status">Loading news mails and announcements…</p>}
    {state === 'failed' && kind !== 'base' && <p className="news-status" role="status">News mails and announcements could not be loaded right now. Base firmware releases are below.</p>}
    {shown.length ? newsMonths(shown).map(month => <section key={month.month} className="news-month" aria-labelledby={'news-' + month.month}>
      <h2 id={'news-' + month.month}>{month.label}</h2>
      <ol className="news-list">{month.items.map(item => <li key={item.id}>
        {item.kind === 'mail' ? <MailEntry item={item} /> : item.kind === 'base' ? <BaseEntry item={item} /> : <AnnouncementEntry item={item} />}
      </li>)}</ol>
    </section>) : state !== 'loading' && <p className="news-status">{kind === 'all' ? 'Nothing here yet.' : `No ${label.toLowerCase()} yet.`}</p>}
  </div>
}
