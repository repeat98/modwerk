import { useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react'
import { HiatusStatement } from './HiatusStatement'
import { setPageMetadata } from '../page-metadata'
import { FIRMWARE_PAUSED, HIATUS_DESCRIPTION, HIATUS_TITLE, PAUSE_MESSAGE, SITE_HIATUS } from '../config/hiatus'
import { ModdingGuidelines } from '../legal/ModdingGuidelines'
import { getRoute } from '../routing'
import { CreditsPage } from './CreditsPage'
import { OCTABAM_CREDIT } from './credits'
import { OfficialLink } from './OfficialLink'
import { BrandMark } from './BrandMark'
import { HiatusContext, useHiatusLinks } from './hiatus-context'
import { Icon } from './Icon'
import { RestoreFirmware } from './RestoreFirmware'
import './hiatus.css'

const pages = [
  { id: 'hiatus', label: 'A note from Jannik', compact: 'Note', title: HIATUS_TITLE },
  { id: 'restore', label: 'Restore stock firmware', compact: 'Restore stock', title: 'Restore stock firmware' },
  { id: 'modding-guidelines', label: 'Modding guidelines', compact: 'Guidelines', title: 'Modding guidelines' },
  { id: 'octabam', label: 'Octabam', title: 'Octabam' },
]

function subscribe(callback: () => void) {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}

const current = () => getRoute('hiatus')

export function Site({ children }: { children: ReactNode }) {
  return SITE_HIATUS ? <SiteHiatus firmwarePaused={FIRMWARE_PAUSED}>{children}</SiteHiatus> : children
}

/** Only the home page and its companion pages take over. Saved links, including
 * account verification and private reports, still open the original interface. */
export function SiteHiatus({ children, firmwarePaused = true }: { children?: ReactNode; firmwarePaused?: boolean }) {
  const route = useSyncExternalStore(subscribe, current, () => 'hiatus')
  const [id, detail] = route.split('/')
  const page = pages.find(item => item.id === id)
  useLayoutEffect(() => {
    if (!page) return
    setPageMetadata({ title: page.title + ' · Modwerk', description: HIATUS_DESCRIPTION, url: new URL('.', document.baseURI).href })
    if (page.id !== 'modding-guidelines' || !detail) window.scrollTo(0, 0)
  }, [page, detail])

  if (!page) return <HiatusContext.Provider value={firmwarePaused ? 'paused' : 'open'}>{children}</HiatusContext.Provider>
  return <div className="hiatus-page">
    <header className="hiatus-masthead">
      <a className="hiatus-brand" href="#hiatus"><BrandMark size={32} />Modwerk</a>
      <a className="hiatus-legacy" href="#overview">Visit the interface<Icon name="arrow" size={14} /></a>
    </header>
    <nav className="hiatus-tabs" aria-label="Modwerk">
      {pages.map(item => <a key={item.id} href={'#' + item.id} aria-current={page === item ? 'page' : undefined}>
        {item.compact ? <><span className="hiatus-full-label">{item.label}</span><span className="hiatus-short-label">{item.compact}</span></> : item.label}
      </a>)}
    </nav>
    <main>
      {id === 'hiatus' ? <HiatusStatement firmwarePaused={firmwarePaused} /> :
        id === 'modding-guidelines' ? <ModdingGuidelines embedded activeTopic={detail ? route : undefined} /> :
        <article className={id === 'restore' ? 'hiatus-reading hiatus-recovery' : 'hiatus-reading'}>
          <h1>{page.title}</h1>
          {id === 'restore' ? <RestoreFirmware key={detail} machine={detail} firmwarePaused={firmwarePaused} /> : <Octabam />}
        </article>}
    </main>
    <footer className="hiatus-footer">
      <a href="#privacy">Privacy</a>
      <a href="#impressum">Impressum</a>
    </footer>
  </div>
}

function Octabam() {
  return <>
    <div className="hiatus-letter">
      <p><strong>There’s only one original flasher this platform was built on and that is Octabam.</strong></p>
      <p>Thank you, Sam, for what you built and for everything it made possible for the rest of us.</p>
      <p><OfficialLink href={OCTABAM_CREDIT.links[0].href}>Octabam on GitHub</OfficialLink></p>
    </div>
    <CreditsPage belowOctabam />
  </>
}

export function HiatusNotice({ machine, only }: { machine: string; only?: 'note' | 'restore' }) {
  const links = useHiatusLinks(machine)
  if (!links) return null
  const { note, restore } = links
  return <>
    {only !== 'note' && <a href={restore.href}><Icon name={restore.icon} /><span>{restore.label}</span></a>}
    {only !== 'restore' && <a href={note.href} className="hiatus-note"><Icon name={note.icon} /><span>{note.label}</span></a>}
  </>
}

export function InstallPause({ machine }: { machine: string }) {
  return <section className="hub-section">
    <h3>{PAUSE_MESSAGE}</h3>
    <p>You can keep using what’s already installed and back up your work.</p>
    <a className="text-button" href={'#restore/' + machine}>Restore stock firmware<Icon name="arrow" size={15} /></a>
  </section>
}
