// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import { GoalDiamond, costsCovered, goalState, monthElapsed, useKofiCoverage, type KofiCoverage } from './SupportDialog'
import { countSupportPrompt, trackUsage } from '../community/usage'
import { answerSupportPrompt } from '../community/support-prompt'
import { COMMUNITY_MODULES } from '../community/modules'
import { deviceMaintainers, deviceNames, money, type DeviceMaintainer, type MaintainerSupport } from '../community/device-support'
import { DEVELOPMENT_DISCORD_URL } from '../config/development-discord'
import { SUPPORT_COSTS, SUPPORT_OWNER, SUPPORT_URL } from '../config/support'
import { DeviceImage, MachinePhotoCredits } from '../devices/DeviceImage'
import { DEVICES, DEVICES_BY_ID, type DeviceProfile } from '../devices/registry'
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '../support'
import { apiUrl, assetUrl } from '../hosting'
import { ForumAvatar } from '../community/ForumIdentity'
import './support-page.css'

const monthName = (month: string) => { const date = new Date(month + '-01T00:00:00Z'); return Number.isNaN(date.getTime()) ? month : date.toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }) }
const isOwner = (login: string) => login.toLowerCase() === SUPPORT_OWNER.toLowerCase()
/** The name a reviewed module gives its author's login, else the login. */
function personName(login: string) {
  if (isOwner(login)) return 'Jannik Aßfalg'
  const name = COMMUNITY_MODULES.find(module => module.author.toLowerCase() === login.toLowerCase())?.authorName
  return name && name.toLowerCase() !== login.toLowerCase() ? name : '@' + login
}

type Maintainers = { month: string; maintainers: MaintainerSupport[] }
function readMaintainers(value: unknown): Maintainers | null {
  const data = value as Partial<Maintainers> | null
  return data && typeof data.month === 'string' && Array.isArray(data.maintainers) ? { month: data.month, maintainers: data.maintainers } : null
}

/** This month's tips against a goal: the amount raised, the goal, a bar and the month. Without a goal, the amount alone. */
function Meter({ raised, goal, currency, month, goalLabel = 'goal' }: { raised: number; goal: number | null; currency: string; month: string; goalLabel?: string }) {
  const amount = money(raised, currency), target = goal ? money(goal, currency) : '', name = monthName(month)
  // The same colours as the sidebar's chip: red behind the month, ochre on pace, green covered, a rainbow from 150%.
  const state = goal ? goalState(Math.floor(raised / goal * 100), monthElapsed(month)) : undefined
  return <div className="support-meter" data-state={state}>
    <p className="support-meter-figures"><strong>{amount}</strong> <span>{goal ? `of ${target} ${goalLabel}` : 'in tips'}</span>{state === 'rainbow' && <> <GoalDiamond size={14} /></>}</p>
    {goal ? <div className="support-meter-bar" role="img" aria-label={`${amount} of ${target} ${goalLabel} in ${name}`}><span style={{ width: Math.min(100, Math.round(raised / goal * 100)) + '%' }} /></div> : null}
    <p className="support-meter-month">{name}{goal ? ' · ' + (raised < goal ? `${money(Math.ceil(goal - raised), currency)} still needed` : raised - goal >= 1 ? `${money(Math.floor(raised - goal), currency)} over the ${goalLabel}` : 'covered') : null}</p>
  </div>
}

/** One maintainer's month, or nothing until their webhook is connected. */
export function MaintainerGoal({ support }: { support: Pick<MaintainerSupport, 'goal' | 'currency' | 'month' | 'total'> }) {
  if (support.total === null) return null
  return <Meter raised={support.total} goal={support.goal} currency={support.currency} month={support.month} />
}

function KofiButton({ href, label, primary = false, onClick }: { href: string; label: string; primary?: boolean; onClick?: () => void }) {
  return <a className={'button ' + (primary ? 'button-primary' : 'button-quiet') + ' support-kofi'} href={href} target="_blank" rel="noopener noreferrer" aria-label={label + ' (opens in a new tab)'} onClick={onClick}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h13v8a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V7ZM17 8h2a3 3 0 0 1 0 6h-2M3 22h16" /><path className="ko-fi-heart" d="m10.5 16.2-3.3-3.3a2 2 0 0 1 2.9-2.8l.4.4.4-.4a2 2 0 0 1 2.9 2.8Z" /></svg>
    Support on Ko-fi<span aria-hidden="true">↗</span>
  </a>
}
// Clicks on the site's Ko-fi keep the dialog's count, so the statistics continue across the change to a page.
const siteKofi = () => { trackUsage('support_link_opened'); countSupportPrompt('dialog-kofi'); answerSupportPrompt('kofi') }

/** The site itself: what it costs to run, and what tips to the site's Ko-fi covered this month. */
function SiteSupport({ coverage }: { coverage: KofiCoverage | null }) {
  const costs = SUPPORT_COSTS, covered = costs.monthly > 0 ? costsCovered(costs, coverage) : null
  return <section className="support-site" aria-labelledby="support-site-title">
    <div className="support-site-copy">
      <h2 id="support-site-title">The site</h2>
      <p>I run Modwerk in my free time, most of it on the base firmware and on reviewing code. Tips cover hosting and the tokens it is built with{costs.monthly > 0 ? <>, about <strong>{money(costs.monthly, 'EUR')} a month</strong></> : null}.</p>
    </div>
    {covered && <Meter raised={covered.covered} goal={costs.monthly} currency="EUR" month={covered.month} goalLabel="running costs" />}
    <KofiButton href={SUPPORT_URL} label="Support the site on Ko-fi" primary onClick={siteKofi} />
  </section>
}

type Supporters = { month: string; thisMonth: string[]; allTime: string[] }
const names = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === 'string') ? value as string[] : null
export function readSupporters(value: unknown): Supporters | null {
  const data = value as Partial<Supporters> | null, thisMonth = names(data?.thisMonth), allTime = names(data?.allTime)
  return data && typeof data.month === 'string' && thisMonth && allTime ? { month: data.month, thisMonth, allTime } : null
}

/** Public Ko-fi supporters of the site and the device maintainers, by name only and newest first: this month or all time. */
export function SupporterBoard({ initial = null }: { initial?: Supporters | null }) {
  const [data, setData] = useState<Supporters | null>(initial), [view, setView] = useState<'month' | 'all'>('month')
  useEffect(() => {
    if (initial) return
    let live = true
    fetch(apiUrl('/support/supporters'), { credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(reply => reply.ok ? reply.json() : null).then(readSupporters).catch(() => null)
      .then(value => { if (live) setData(value) })
    return () => { live = false }
  }, [initial])
  if (!data) return null
  const list = view === 'month' ? data.thisMonth : data.allTime
  return <section className="support-supporters" aria-labelledby="support-supporters-title">
    <div className="support-supporters-head">
      <div>
        <h2 id="support-supporters-title">Supporters</h2>
        <p>Thank you! These people keep Modwerk and its maintainers going.</p>
      </div>
      <div className="support-supporters-tabs" role="group" aria-label="Period">
        <button type="button" aria-pressed={view === 'month'} onClick={() => setView('month')}>{monthName(data.month)}</button>
        <button type="button" aria-pressed={view === 'all'} onClick={() => setView('all')}>All time</button>
      </div>
    </div>
    {/* Everyone alike, newest first: a wall of thanks, not a ranking. */}
    <ul className="support-wall">
      {list.map(name => <li key={name}><ForumAvatar username={name} /><span className="support-wall-name">{name}</span></li>)}
      <li className="is-open"><a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" onClick={siteKofi} aria-label="Add your name: support on Ko-fi (opens in a new tab)"><span className="support-wall-face" aria-hidden="true">+</span><span className="support-wall-name">Your name here</span></a></li>
    </ul>
    {!list.length && <p className="support-supporters-empty">{view === 'month' ? 'No public supporters yet this month.' : 'No public supporters yet.'}</p>}
    <p className="support-supporters-note">Everyone who tipped the site or a device maintainer publicly on Ko-fi, newest first. Amounts are never shown; tips marked private stay off.</p>
  </section>
}

function MaintainerTile({ person, support, failed }: { person: DeviceMaintainer; support?: MaintainerSupport; failed: boolean }) {
  const name = personName(person.login), title = deviceNames(person.devices).join(' · ')
  const device = DEVICES_BY_ID[person.devices[0].id]
  const owner = isOwner(person.login)
  // The photo and title open the maintainer's Ko-fi, the same place as the button; without a link they stay plain.
  const kofi = owner ? SUPPORT_URL : support?.koFiUrl
  const kofiLink = kofi ? { href: kofi, target: '_blank', rel: 'noopener noreferrer', onClick: owner ? siteKofi : undefined } : null
  const action = owner ? <KofiButton href={SUPPORT_URL} label={'Support ' + name + ' on Ko-fi'} onClick={siteKofi} />
    : support?.koFiUrl ? <KofiButton href={support.koFiUrl} label={'Support ' + name + ' on Ko-fi'} />
    : failed ? <p className="support-tile-note">The Ko-fi link could not be loaded. Try again later.</p>
    : support ? <p className="support-tile-note">No Ko-fi link yet.</p>
    : <span className="support-tile-pending" aria-hidden="true" />
  return <article className="support-tile">
    {/* The photo repeats the title's link for the pointer; keyboard and screen readers use the title. */}
    {kofiLink ? <a className="support-tile-art" {...kofiLink} tabIndex={-1} aria-hidden="true"><DeviceImage device={device} /></a>
      : <div className="support-tile-art" aria-hidden="true"><DeviceImage device={device} /></div>}
    <div className="support-tile-body">
      <h3>{kofiLink ? <a {...kofiLink} aria-label={'Support ' + name + ' on Ko-fi for ' + title + ' (opens in a new tab)'}>{title}</a> : title}</h3>
      <p className="support-tile-by">Maintained by <a href={'https://github.com/' + person.login} target="_blank" rel="noreferrer">{name}</a></p>
      {owner ? <p className="support-tile-note">Tips go to the same Ko-fi as the site’s.</p> : support && <MaintainerGoal support={support} />}
      <div className="support-tile-action">{action}</div>
    </div>
  </article>
}

/** Devices no machine.json names a maintainer for, one per name (the Analog Four MKI and MKII are one), in machine order. */
function unmaintainedDevices(): DeviceProfile[] {
  const taken = new Set(deviceMaintainers().flatMap(person => person.devices.map(device => device.name)))
  const seen = new Set<string>()
  return DEVICES.filter(device => {
    if (taken.has(device.name) || seen.has(device.name)) return false
    seen.add(device.name)
    return true
  })
}

/** A mail to support, the subject naming the device. */
const applyHref = (device: DeviceProfile) => `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Maintainer application: ' + device.name)}`

function OpenTile({ device }: { device: DeviceProfile }) {
  return <a className="support-open-tile" href={applyHref(device)} aria-label={'Apply as the ' + device.name + ' maintainer (opens your mail app)'}>
    <span className="support-open-art" aria-hidden="true"><DeviceImage device={device} /></span>
    <span className="support-open-body"><strong>{device.name}</strong><span className="support-open-cta">Apply as a maintainer<Icon name="arrow" size={14} /></span></span>
  </a>
}

/** #support: the site's own running costs and Ko-fi first, its supporters, each device maintainer with their Ko-fi and their month's goal, the devices still looking for one, then other ways to help. */
export function SupportPage() {
  const coverage = useKofiCoverage()
  const [data, setData] = useState<Maintainers | null>(null), [failed, setFailed] = useState(false)
  useEffect(() => {
    trackUsage('support_opened') // Only the event name is sent, like every other count.
    let live = true
    fetch(apiUrl('/support/maintainers'), { credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(reply => reply.ok ? reply.json() : null).then(readMaintainers).catch(() => null)
      .then(value => { if (!live) return; setData(value); setFailed(!value) })
    return () => { live = false }
  }, [])
  // The site owner's card comes last: the page leads with the other maintainers.
  const people = deviceMaintainers().sort((a, b) => Number(isOwner(a.login)) - Number(isOwner(b.login)))
  const open = unmaintainedDevices()
  const supportOf = (login: string) => data?.maintainers.find(item => item.login.toLowerCase() === login.toLowerCase())
  return <div className="support-page">
    <header className="page-heading support-heading"><div>
      <h1>Support Modwerk</h1>
      <p>Modwerk is free to use. It grew out of octabam and the people who build, test and share modules.</p>
    </div><img className="support-jar" src={assetUrl('support-jar.svg')} alt="" /></header>

    <SiteSupport coverage={coverage} />

    <SupporterBoard />


    <section id="support-maintainers" className="support-maintainers-section" aria-labelledby="support-maintainers-title">
      <div className="support-section-heading">
        <h2 id="support-maintainers-title">Device maintainers</h2>
        <p>Each device has one maintainer who looks after it on Modwerk. Tips go straight to them on Ko-fi.</p>
      </div>
      <div className="support-tiles">{people.map(person => <MaintainerTile key={person.login} person={person} support={supportOf(person.login)} failed={failed} />)}</div>
    </section>

    {open.length > 0 && <section id="support-open" className="support-open-section" aria-labelledby="support-open-title">
      <div className="support-section-heading">
        <h2 id="support-open-title">Looking for maintainers</h2>
        <p>These devices have no maintainer yet. Know one well and want to look after it on Modwerk? Apply by mail to <a href={SUPPORT_MAILTO}>{SUPPORT_EMAIL}</a>.</p>
      </div>
      <div className="support-open-tiles">{open.map(device => <OpenTile key={device.id} device={device} />)}</div>
    </section>}

    <section className="support-ways-section" aria-labelledby="support-ways-title">
      <h2 id="support-ways-title">Help out</h2>
      <ul className="support-ways-list">
        <li><a href={DEVELOPMENT_DISCORD_URL} target="_blank" rel="noopener noreferrer">Join the Discord<span aria-hidden="true"> ↗</span></a><span>Trade ideas, ask questions, help others.</span></li>
        <li><a href="#forum">Share a test or bug report</a><span>In the forum: the machine, OS version and what you heard.</span></li>
        <li><a href="#submit">Contribute code</a><span>The guide to building and submitting a module.</span></li>
      </ul>
    </section>

    <footer className="support-footer">
      <p>Module authors have their own Ko-fi cups on their module pages.</p>
      <MachinePhotoCredits />
    </footer>
  </div>
}
