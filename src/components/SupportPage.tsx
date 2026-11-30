// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import { SupportCosts, useKofiCoverage, type KofiCoverage } from './SupportDialog'
import { countSupportPrompt, trackUsage } from '../community/usage'
import { answerSupportPrompt } from '../community/support-prompt'
import { COMMUNITY_MODULES } from '../community/modules'
import { deviceMaintainers, deviceNames, money, type DeviceMaintainer, type MaintainerSupport } from '../community/device-support'
import { DEVELOPMENT_DISCORD_URL } from '../config/development-discord'
import { SUPPORT_OWNER, SUPPORT_URL } from '../config/support'
import { apiUrl } from '../hosting'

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

/** The bar for one maintainer's month: tips against their own goal, in their goal's currency. */
export function MaintainerGoal({ support }: { support: Pick<MaintainerSupport, 'goal' | 'currency' | 'month' | 'total'> }) {
  if (support.total === null) return null
  const total = money(support.total, support.currency), month = monthName(support.month)
  if (!support.goal) return <figure className="support-costs"><p>{total} in Ko-fi tips in {month}</p></figure>
  const goal = money(support.goal, support.currency)
  return <figure className="support-costs">
    <figcaption>Monthly goal: <strong>{goal}</strong></figcaption>
    <div className="support-costs-bar" role="img" aria-label={`${total} of ${goal} in ${month}`}><span style={{ width: Math.min(100, Math.round(support.total / support.goal * 100)) + '%' }} /></div>
    <p>{total} of {goal} in {month}</p>
  </figure>
}

function KofiButton({ href, label, onClick }: { href: string; label: string; onClick?: () => void }) {
  return <a className="button button-primary" href={href} target="_blank" rel="noopener noreferrer" aria-label={label + ' (opens in a new tab)'} onClick={onClick}>Support on Ko-fi <span aria-hidden="true">↗</span></a>
}

function MaintainerCard({ person, support, failed, coverage }: { person: DeviceMaintainer; support?: MaintainerSupport; failed: boolean; coverage: KofiCoverage | null }) {
  const name = personName(person.login), devices = deviceNames(person.devices).join(' · ')
  const byline = <p className="support-maintainer-by">Maintained by <a href={'https://github.com/' + person.login} target="_blank" rel="noreferrer">{name}</a></p>
  if (isOwner(person.login)) return <article className="support-maintainer">
    <h3>{devices}</h3>{byline}
    <p>I run this site in my free time, maintain the Octatrack base and review the code people submit. Tips to my Ko-fi also cover Modwerk’s running costs.</p>
    <SupportCosts coverage={coverage} />
    <div className="support-maintainer-actions"><KofiButton href={SUPPORT_URL} label={'Support ' + name + ' on Ko-fi'} onClick={() => { trackUsage('support_link_opened'); countSupportPrompt('dialog-kofi'); answerSupportPrompt('kofi') }} /></div>
  </article>
  return <article className="support-maintainer">
    <h3>{devices}</h3>{byline}
    {support && <MaintainerGoal support={support} />}
    <div className="support-maintainer-actions">{support?.koFiUrl ? <KofiButton href={support.koFiUrl} label={'Support ' + name + ' on Ko-fi'} /> : <p className="service-note">{failed ? 'The Ko-fi link could not be loaded. Try again later.' : support ? 'No Ko-fi link yet.' : 'Loading…'}</p>}</div>
  </article>
}

/** #support: the ways to help, and each device maintainer with their Ko-fi and their month's goal. */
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
  const people = deviceMaintainers()
  const supportOf = (login: string) => data?.maintainers.find(item => item.login.toLowerCase() === login.toLowerCase())
  return <div className="support-page">
    <div className="page-heading"><div>
      <h1><span className="support-heart"><Icon name="heart" size={22} /></span>Support Modwerk</h1>
      <p>Modwerk grew out of octabam and the work of people who build, test and share modules for their instruments. It is free to use.</p>
    </div></div>
    <section className="support-page-section" aria-labelledby="support-ways-title">
      <h2 id="support-ways-title">Help out</h2>
      <ul className="support-ways">
        <li><a href={DEVELOPMENT_DISCORD_URL} target="_blank" rel="noopener noreferrer">Join the Discord</a> to trade ideas, ask questions or help someone get a module running.</li>
        <li><a href="#forum">Share a test or bug report in the forum.</a> Include the machine, OS version and what you heard or saw.</li>
        <li><a href="#submit">Contribute code.</a> The guide covers building a module and submitting your changes for review.</li>
      </ul>
    </section>
    <section className="support-page-section" aria-labelledby="support-maintainers-title">
      <h2 id="support-maintainers-title">Device maintainers</h2>
      <p>Each device has one maintainer who looks after it on Modwerk. Tips go straight to them on Ko-fi.</p>
      <div className="support-maintainers">{people.map(person => <MaintainerCard key={person.login} person={person} support={supportOf(person.login)} failed={failed} coverage={coverage} />)}</div>
      <p className="service-note">Module authors have their own Ko-fi cups on their module pages.</p>
    </section>
  </div>
}
