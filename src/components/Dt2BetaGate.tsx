import { useEffect, useRef } from 'react'
import { betaJoinButton, useBetaPlaces } from '../community/beta-join'
import type { Configuration } from '../config/workspace'
import { DEVICES_BY_ID, deviceHref } from '../devices/registry'
import { Dt2Hub, type Dt2HubView } from './Dt2Hub'
import { dormantDt2Link } from './dt2-dormant'
import { LinkHero } from './LinkHero'

const LIBRARY = deviceHref('digitakt-ii')
const noop = () => {}

/**
 * The Digitakt II's page (#digitakt-ii/unit, /set, /setup) for everyone without beta access: the page itself underneath,
 * not connected, inert and dimmed, under a dialog that asks them to join the beta (Join beta with the places taken, as the
 * library's button) or go back to the library. Nothing asks for MIDI: the page reads a link that never connects
 * (dt2-dormant.ts). `open`: once the session has loaded; until then the page shows without the dialog, so a beta tester
 * reloading it never sees the dialog flash.
 */
export function Dt2BetaGate({ open, view, sets, selectedId }: { open: boolean; view: Dt2HubView; sets: Configuration[]; selectedId?: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const join = betaJoinButton(useBetaPlaces(open), DEVICES_BY_ID['digitakt-ii'].name)
  useEffect(() => {
    const element = dialog.current
    if (!open || !element) return
    element.showModal(); element.querySelector('h2')?.focus()
    return () => element.close()
  }, [open])
  return <>
    <div className="beta-gate-page" inert>
      <Dt2Hub view={view} link={dormantDt2Link()} sets={sets} selectedId={selectedId} header={null} grid={null}
        onSelect={noop} onSync={noop} onInstall={noop} onNew={noop} onSetAction={noop} />
    </div>
    {open && <dialog ref={dialog} className="base-install-dialog beta-join beta-gate is-intro" aria-labelledby="beta-gate-title" aria-describedby="beta-gate-intro"
      onCancel={event => { event.preventDefault(); window.location.assign(LIBRARY) }}>
      <LinkHero machine="digitakt-ii" />
      <h2 id="beta-gate-title" className="link-title" tabIndex={-1}>Your Digitakt II page is for beta testers</h2>
      <p id="beta-gate-intro" className="base-install-intro">Join the beta to connect your Digitakt II and load modules onto it over USB. The library stays open to everyone.</p>
      <footer className="base-install-footer">
        <a className="button button-quiet" href={LIBRARY}>Back to the library</a>
        <div className="base-install-actions">
          <a className="button button-primary" href={join.href ?? undefined} aria-disabled={!join.href || undefined} aria-label={join.label} title={join.href ? undefined : join.label}>{join.text}</a>
        </div>
      </footer>
    </dialog>}
  </>
}
