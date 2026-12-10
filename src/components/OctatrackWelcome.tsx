import { useRef } from 'react'
import { BaseDialogFrame, BaseIntro, StagePlan, type BasePromise } from './BaseDialogFrame'
import { LinkHero } from './LinkHero'
import { Icon } from './Icon'
import { BASE_RECOVERY_NOTICE, USB_BROWSERS } from '../firmware-notices'
import { CARD_SET_FILE } from '../engine/elekloader/card-set'
import type { OctatrackLink } from '../engine/elekloader/octatrack-link'
import { useOctatrackLink } from '../hooks/useOctatrackLink'

// Only what the base and the sync dialog do today (BaseInstallDialog's ALSO_NEW, LoadDialog).
const NEW: BasePromise[] = [
  ['wave', 'Modules over USB', ', no card and no restart', true],
  ['download', 'Base updates over USB', ' after the first install'],
]
// Two ways to load a module set once the base is on: a USB sync (LoadDialog) or the set as one file on the card
// (UnitPanel.tsx CardSetButton). Both stay in the steps; a browser without WebUSB is told so by `missing`.
const JOURNEY = [
  ['Install the base once', 'From the card.'],
  ['Pick modules', 'From the library.'],
  ['Sync over USB or the card', `Over USB, or copy ${CARD_SET_FILE} to the card.`],
] as const

/**
 * The welcome to modules over USB: what is new, the way there in three steps (both
 * ways to load modules: USB or a file on the card), what it needs, and the first step. Set up opens the base install
 * guide for the current install. A browser without WebUSB (`usbBrowser` false, or the link says unsupported) is told the
 * card is its way. `savedSets`: this browser has configurations from before.
 */
export function OctatrackWelcome({ link, usbBrowser, savedSets = false, onSetUp, onLater }: {
  link: OctatrackLink | null; usbBrowser: boolean; savedSets?: boolean; onSetUp: () => void; onLater: () => void
}) {
  const finished = useRef(false), { status } = useOctatrackLink(link), usb = usbBrowser && (!link || status !== 'unsupported')
  return <BaseDialogFrame intro canClose busy={false} focus="welcome" finishedRef={finished} onClose={onLater} footer={<>
    <div className="base-install-actions">
      <button type="button" className="button button-quiet" onClick={() => { finished.current = true; onLater() }}>Later</button>
      <button type="button" className="button button-primary" onClick={() => { finished.current = true; onSetUp() }}>Set up my Octatrack<Icon name="arrow" size={16} /></button>
    </div>
  </>}>
    <BaseIntro hero={<LinkHero label="USB" />} title="Modules now load over USB, for everyone" promises={NEW} beta={false}
      intro="Send modules to your Octatrack straight from this page."
      route={usb ? undefined : <>This browser can’t use USB, so modules go on the card. For USB, use {USB_BROWSERS}.</>} />
    <section className="base-install-stage" aria-labelledby="welcome-steps-title">
      <h3 id="welcome-steps-title" className="sr-only">How it works</h3>
      <StagePlan stages={JOURNEY} progressLabel="How it works" />
      {savedSets && <p className="link-hint">Your saved configurations are here as module sets.</p>}
      <details className="base-install-recovery"><summary>Before you install</summary><p>{BASE_RECOVERY_NOTICE}</p></details>
    </section>
  </BaseDialogFrame>
}
