import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { assetUrl } from '../hosting'
import { DEVELOPMENT_DISCORD_URL } from '../config/development-discord'
import { SUPPORT_URL } from '../config/support'
import { api, post } from './api'
import { useReconnectRetry } from './useReconnectRetry'
import { useCommunity } from './context'
import { COMMUNITY_MODULES } from './modules'
import { DEVICES_BY_ID } from '../devices/registry'
import { ZOOM_EFFECTS, zoomEffectThumbnail } from '../devices/zoom-effects'
import { claimDiscordInvite, discordInviteHandledHere } from './discord-invite'
import discordInvitation from '../../docs/news/development-discord-announcement.json'
import audioPreviewAnnouncement from '../../docs/announcements/audio-previews-2026-10-13.draft.json'
import { AUDIO_PREVIEW_GUIDE_HREF, LEGACY_AUDIO_PREVIEW_GUIDE_HREF } from '../components/audio-preview-guide'
import { accountHref } from './member-access'
import type { BellItem } from './notification-contract'
import type { NotificationLine } from './notification-text'
import { dismissPublicAnnouncement, latestPublicAnnouncement, pageBusy, publicAnnouncementDismissed, publicAnnouncementLine } from './public-announcement'
import { countSupportPrompt, trackAnnouncement, trackUsage } from './usage'
import { answerSupportPrompt } from './support-prompt'
import { EmailFrequencySurveyCard, type EmailFrequencySurveyCardState } from './EmailFrequencySurveyCard'

/** The same card is used in the public prompt and the operator's preview. It never takes focus. `signup` adds Create account to a Discord card. */
export function PublicAnnouncementCard({ line: given, signup, onDismiss, onOpen }: { line: NotificationLine; signup?: string; onDismiss: () => void; onOpen: (action?: 'signup') => void }) {
  // Already-published cards and shared links keep working after the walkthrough moves.
  const line = given.href === LEGACY_AUDIO_PREVIEW_GUIDE_HREF ? { ...given, href: AUDIO_PREVIEW_GUIDE_HREF } : given
  const titleId = useId(), moduleLink = /^#(?:[a-z0-9-]+\/)?module\//.test(line.href), supportLink = !!SUPPORT_URL && line.href === SUPPORT_URL, discordLink = line.href === DEVELOPMENT_DISCORD_URL, previewGuide = line.href === AUDIO_PREVIEW_GUIDE_HREF, external = /^https?:/.test(line.href)
  const betaInvite = line.href === '#beta/join/public'
  const action = <a className="public-announcement-action" href={line.href} {...(external ? { target: '_blank', rel: 'noreferrer' } : {})} onClick={() => { if (supportLink) { trackUsage('support_link_opened'); countSupportPrompt('announcement-kofi'); answerSupportPrompt('kofi') } onOpen() }}>{supportLink && <Icon name="heart" size={15} />}{discordLink && <img src={assetUrl('auth/discord.svg')} width={20} height={15} alt="" />}{supportLink ? 'Support on Ko-fi' : discordLink ? 'Join Discord' : betaInvite ? 'Join the beta' : previewGuide ? 'Show me how' : moduleLink ? 'Explore module' : 'Take a look'}<Icon name="arrow" size={16} />{external && <span className="sr-only"> (opens in a new tab)</span>}</a>
  // A module's news prints its sleeve and its own summary instead of the stock sentence.
  const mod = moduleLink && !previewGuide ? COMMUNITY_MODULES.find(item => item.href === line.href.split('?')[0]) : undefined
  // Zoom effects have no sleeve; they show their own thumbnail.
  const effect = mod && ZOOM_EFFECTS.find(item => item.machine + '-' + item.id === mod.id)
  if (mod) return <section className="public-announcement-card is-module" aria-labelledby={titleId} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onDismiss() } }}>
    <a className={'public-announcement-sleeve' + (effect ? ' is-thumbnail' : '')} href={line.href} tabIndex={-1} aria-hidden="true" onClick={() => onOpen()}><img src={effect ? zoomEffectThumbnail(effect) : assetUrl('module-sleeves/' + mod.id + '.svg')} alt="" onError={event => { event.currentTarget.parentElement!.hidden = true }} /></a>
    <button type="button" className="icon-button" aria-label="Dismiss announcement" onClick={onDismiss}><Icon name="close" size={17} /></button>
    <div className="public-announcement-body">
      <span className="public-announcement-new">{line.kind === 'module_update' ? 'Update' : 'New module'}{DEVICES_BY_ID[mod.machine] ? ' for ' + DEVICES_BY_ID[mod.machine].name : ''}</span>
      <h2 id={titleId}>{mod.name}</h2>
      <p className="public-announcement-by">by {mod.authorName}</p>
      {mod.summary && <p>{mod.summary}</p>}
      <a className="public-announcement-action" href={line.href} onClick={() => onOpen()}>Explore {mod.name}<Icon name="arrow" size={16} /></a>
    </div>
  </section>
  return <section className="public-announcement-card" aria-labelledby={titleId} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onDismiss() } }}>
    <header>
      <span className="public-announcement-brand"><img src={assetUrl('modwerk-mark.svg')} width={28} height={28} alt="" /><span>Modwerk news</span></span>
      <button type="button" className="icon-button" aria-label="Dismiss announcement" onClick={onDismiss}><Icon name="close" size={17} /></button>
    </header>
    {moduleLink && !previewGuide && <span className="public-announcement-kicker">Module news</span>}
    <h2 id={titleId}>{line.text}</h2>
    {line.excerpt && <p>{line.excerpt}</p>}
    {supportLink && <a className="public-announcement-credits" href="#credits" onClick={() => onOpen()}>Credits<Icon name="arrow" size={14} /></a>}
    {discordLink && signup ? <div className="public-announcement-actions">{action}<a className="public-announcement-action" href={signup} onClick={() => onOpen('signup')}>Create account<Icon name="arrow" size={16} /></a></div> : action}
  </section>
}

export function PublicAnnouncement({ enabled, next }: { enabled: boolean; next: string }) {
  const { session, loading } = useCommunity(), memberId = session.user?.verified ? session.user.id : null
  const [preview] = useState(() => {
    if (!import.meta.env.DEV) return null
    const value = new URLSearchParams(window.location.search).get('preview')
    return value === 'discord-member' || value === 'discord-visitor' || value === 'previews-announcement' ? value : null
  })
  const [previewDismissed, setPreviewDismissed] = useState(false)
  const previewCopy = preview === 'previews-announcement' ? audioPreviewAnnouncement : discordInvitation
  if (preview) return previewDismissed ? null : <aside className="public-announcement" aria-label="Public announcement"><PublicAnnouncementCard line={{ kind: 'announcement', text: previewCopy.title, excerpt: previewCopy.body, href: preview === 'previews-announcement' ? AUDIO_PREVIEW_GUIDE_HREF : DEVELOPMENT_DISCORD_URL, ids: ['preview'], seen: false, created_at: '', actor: null, official: true, avatar: null }} signup={preview === 'discord-visitor' ? accountHref('register', next) : undefined} onDismiss={() => setPreviewDismissed(true)} onOpen={() => setPreviewDismissed(true)} /></aside>
  // A new account starts with its own survey eligibility and public acknowledgements.
  return <PublicAnnouncementContent key={session.user?.id ?? 'visitor'} memberId={memberId} signup={session.user ? undefined : accountHref('register', next)} enabled={enabled && !loading} />
}
function PublicAnnouncementContent({ memberId, signup, enabled }: { memberId: string | null; signup?: string; enabled: boolean }) {
  const member = !!memberId
  const [news, setNews] = useState<BellItem | null>(null), [visible, setVisible] = useState<string | null>(null), counted = useRef(''), presented = useRef('')
  const [survey, setSurvey] = useState<EmailFrequencySurveyCardState | null>(null)
  const [failed, setFailed] = useState(false), [revision, setRevision] = useState(0)
  const item = survey ? null : news
  const promptId = survey ? 'email-frequency-survey' : item?.id
  const discord = item?.url === DEVELOPMENT_DISCORD_URL
  useEffect(() => {
    const controller = new AbortController()
    void api<{ items: BellItem[]; showEmailFrequencySurvey?: boolean }>(member ? '/announcements/mine' : '/announcements', { signal: controller.signal }).then(value => {
      // The anonymous feed carries no member state; local dismissal supplies it instead.
      if (!controller.signal.aborted) {
        setFailed(false)
        setNews(latestPublicAnnouncement(member ? value.items : value.items.map(item => ({ ...item, seen: false }))))
        setSurvey(member && value.showEmailFrequencySurvey ? 'open' : null)
      }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) }) // Optional news never interrupts the local workspace on a failed read.
    return () => controller.abort()
  }, [member, revision])
  useReconnectRetry(failed, setRevision)
  useEffect(() => {
    if (!promptId) return
    const activeId = promptId
    let timer: number | undefined, cancelled = false
    // Members still claim a handled browser invitation so it stays quiet on other devices too.
    const retired = () => item && (publicAnnouncementDismissed(item.id) || (item.url === DEVELOPMENT_DISCORD_URL && presented.current !== item.id && discordInviteHandledHere()))
    const blocked = () => !enabled || pageBusy()
    function check() {
      if (item && retired()) {
        if (memberId && item.url === DEVELOPMENT_DISCORD_URL) void claimDiscordInvite(memberId).catch(() => {})
        setNews(null); return
      }
      if (blocked()) {
        window.clearTimeout(timer); timer = undefined; setVisible(null)
      } else if (timer === undefined) {
        // Let the page settle. No countdown, sound, backdrop, auto-dismiss or focus change.
        timer = window.setTimeout(() => {
          if (retired()) { setNews(null); return }
          if (blocked()) { timer = undefined; return }
          if (item?.url !== DEVELOPMENT_DISCORD_URL || presented.current === item.id) { setVisible(activeId); return }
          // Claim only once the card can appear, preserving existing browser/account markers.
          void claimDiscordInvite(memberId).then(result => {
            if (cancelled) return
            if (!result.show) { setNews(null); return }
            presented.current = item.id
            timer = undefined
            if (!blocked()) setVisible(activeId)
            else check()
          }).catch(() => { if (!cancelled) setNews(null) })
        }, 4000)
      }
    }
    const observer = new MutationObserver(check)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
    document.addEventListener('visibilitychange', check)
    document.addEventListener('focusin', check); document.addEventListener('focusout', check)
    window.addEventListener('storage', check)
    check()
    return () => { cancelled = true; window.clearTimeout(timer); observer.disconnect(); document.removeEventListener('visibilitychange', check); document.removeEventListener('focusin', check); document.removeEventListener('focusout', check); window.removeEventListener('storage', check) }
  }, [enabled, item, memberId, promptId])
  // Once per card on this page, however often a dialog hides and reveals it. Signed-out views of a Discord card also keep the visitor invitation totals.
  useEffect(() => {
    if (!item || visible !== item.id || counted.current === item.id) return
    counted.current = item.id
    trackAnnouncement('announcement_shown', item.id)
    if (discord) trackUsage(signup ? 'discord_visitor_prompt_shown' : 'discord_member_prompt_shown')
  }, [visible, item, discord, signup])
  function acknowledge(action: 'open' | 'signup' | 'dismiss') {
    if (!item) return
    trackAnnouncement(action === 'dismiss' ? 'announcement_dismissed' : 'announcement_opened', item.id)
    if (discord) {
      trackUsage(signup ? action === 'signup' ? 'discord_visitor_signup_clicked' : action === 'open' ? 'discord_visitor_join_clicked' : 'discord_visitor_dismissed' : action === 'open' ? 'discord_member_join_clicked' : 'discord_member_dismissed')
    }
    dismissPublicAnnouncement(item.id); setNews(null)
    if (member) void post('/announcements/mine', { ids: [item.id] }, 'PATCH').catch(() => {})
  }
  if (!enabled || !promptId || visible !== promptId) return null
  if (survey) return <aside className="public-announcement" aria-label="Email frequency survey"><EmailFrequencySurveyCard state={survey} onChange={setSurvey} /></aside>
  if (!item) return null
  return <aside className="public-announcement" aria-label="Public announcement"><PublicAnnouncementCard line={publicAnnouncementLine(item)} signup={signup} onDismiss={() => acknowledge('dismiss')} onOpen={action => acknowledge(action ?? 'open')} /></aside>
}
