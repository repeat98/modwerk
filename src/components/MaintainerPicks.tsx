// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { pickOptions, pickRowId, pickSetName, pickShown } from '../community/maintainer-picks'
import { MAX_PICKS, type DevicePicks } from '../community/picks'
import { api, post } from '../community/api'
import { useCommunity } from '../community/context'
import { ForumAvatar } from '../community/ForumIdentity'
import { ForumTime } from '../community/ForumTime'
import { useSetWords } from '../community/beta-ui'
import { ALL_MACHINES, DEVICES_BY_ID, deviceHref, deviceTitle } from '../devices/registry'
import { profileHref } from '../routing'
import { Icon } from './Icon'
import './maintainer-picks.css'

type Props = {
  /** The Octatrack modules this visitor may add (beta access included); other machines list every mod. */
  octatrackIds?: ReadonlySet<string>
  /** The machine the visitor last looked at: its row comes first, the others keep the server's machine order. */
  firstDevice?: string
  onCopy: (device: string, name: string, moduleIds: string[]) => void
  /** The library's own card for a module (ModuleCard, DigiModCard), wired by App. */
  renderCard: (device: string, id: string, onBrowse: () => void) => ReactNode
  /** Opening a card remembers this row and card, so the module page's back link returns here (App keeps it). */
  onBrowse?: (pick: DevicePicks, moduleId: string) => void
  /** The row and card to bring back into view once the picks have loaded ("<pickRowId>:<module>"), after the back link. */
  returnTo?: string
  onReturned?: () => void
  /** The picks to show; loaded from the API when left out (tests pass them). */
  picks?: readonly DevicePicks[]
  /** After the signed-in maintainer saves their own picks (App marks Picks seen, so their own save lights no dot). */
  onSaved?: () => void
}

/** The Picks page (#picks): one row per device maintainer, their picked modules as library cards in a row that scrolls
 *  sideways, copied into the visitor's module sets in one click. A signed-in maintainer edits their own rows here.
 *  The root also carries `module-library`, so the cards get the library's cover height, hover text and grid columns. */
export function MaintainerPicksPage({ octatrackIds, firstDevice, onCopy, renderCard, picks: given, onSaved, onBrowse, returnTo, onReturned }: Props) {
  const w = useSetWords()
  const { developer } = useCommunity()
  const [loaded, setLoaded] = useState<readonly DevicePicks[] | null>(given ?? null), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (given) return
    let cancelled = false
    void api<{ picks: DevicePicks[] }>('/community/picks').then(body => { if (!cancelled) setLoaded(body.picks) }).catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [given, attempt])
  // A device may have several maintainers: each edits only their own row.
  const me = developer?.user?.login?.toLowerCase(), mine = (pick: DevicePicks) => !!me && pick.login.toLowerCase() === me
  // `hidden` are picks this visitor cannot add right now (a paused module, beta access): a maintainer's save keeps them.
  const rows = (loaded ?? []).map(pick => ({ ...pick, moduleIds: pick.moduleIds.filter(id => pickShown(pick.device, id, octatrackIds)), hidden: pick.moduleIds.filter(id => !pickShown(pick.device, id, octatrackIds)) }))
    .filter(pick => pick.moduleIds.length || mine(pick) && pickOptions(pick.device, octatrackIds).length)
    .sort((a, b) => Number(b.device === firstDevice) - Number(a.device === firstDevice))
  // Back from a module page: the row, then the card in its carousel, once the rows exist.
  useEffect(() => {
    if (!returnTo || !loaded) return
    const [row, moduleId] = returnTo.split(':')
    document.getElementById('picks-' + row)?.closest('section')?.scrollIntoView({ block: 'start' })
    document.querySelector('[data-pick-row="' + row + '"] [data-pick="' + moduleId + '"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    onReturned?.()
  }, [returnTo, loaded, onReturned])
  const saved = (next: DevicePicks) => { setLoaded(current => current?.map(pick => pickRowId(pick) === pickRowId(next) ? next : pick) ?? null); onSaved?.() }
  return <div className="picks-page module-library">
    <header className="page-heading picks-intro">
      <div><h1>Picks</h1><p>The modules each machine’s maintainer would install first.</p><p className="picks-apply">Want to see your picks here? <a href="#support/maintainers">Apply as a maintainer</a></p></div>
    </header>
    {rows.map(pick => <PickRow key={pickRowId(pick)} onBrowse={moduleId => onBrowse?.(pick, moduleId)} pick={pick} editable={mine(pick)} octatrackIds={octatrackIds} renderCard={renderCard} copyLabel={'Copy to my ' + w.sets} onCopy={() => onCopy(pick.device, pickSetName(pick), pick.moduleIds)} onSaved={saved} />)}
    {loaded && !rows.length && <p className="picks-note">No maintainer has picked modules yet. <a href={deviceHref(ALL_MACHINES)}>Browse the library</a></p>}
    {!loaded && (failed
      ? <p className="file-error" role="alert">Picks could not be loaded. <button type="button" className="text-button" onClick={() => { setFailed(false); setAttempt(count => count + 1) }}>Try again</button></p>
      : <p className="picks-note" role="status">Loading picks…</p>)}
  </div>
}

/** What to do once an edited list has rendered again: focus one of a card's buttons, or bring an added card into view. */
type After = { id: string; act: 'earlier' | 'later' | 'remove' | 'show' }

function PickRow({ pick, editable, octatrackIds, renderCard, copyLabel, onCopy, onSaved, onBrowse }: { onBrowse: (moduleId: string) => void; pick: DevicePicks & { hidden: string[] }; editable: boolean; octatrackIds?: ReadonlySet<string>; renderCard: Props['renderCard']; copyLabel: string; onCopy: () => void; onSaved: (pick: DevicePicks) => void }) {
  const [draft, setDraft] = useState<string[] | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [said, setSaid] = useState('')
  const ids = draft ?? pick.moduleIds, editing = !!draft
  const track = useRef<HTMLOListElement>(null), adder = useRef<HTMLSelectElement>(null), opener = useRef<HTMLButtonElement>(null)
  const after = useRef<After | null>(null), wasEditing = useRef(false)
  const glide = useRef(0), glideTarget = useRef<number | null>(null)
  useEffect(() => () => cancelAnimationFrame(glide.current), [])
  const [edges, setEdges] = useState({ start: true, end: true })
  // Measured again when the row changes size, and when editing ends: while editing the list is a grid that never scrolls.
  useEffect(() => {
    const list = track.current
    if (!list || editing) return
    const update = () => {
      const start = list.scrollLeft < 4, end = list.scrollLeft + list.clientWidth > list.scrollWidth - 4
      setEdges(current => current.start === start && current.end === end ? current : { start, end })
    }
    update()
    list.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(list)
    return () => { list.removeEventListener('scroll', update); observer?.disconnect() }
  }, [ids.length, editing])
  // Entering and leaving edit mode unmounts the button that was pressed, so focus is handed on instead of dropped.
  useEffect(() => {
    if (wasEditing.current !== editing) (editing ? adder : opener).current?.focus()
    wasEditing.current = editing
  }, [editing])
  // React re-inserts a moved card, which drops focus, and a removed card takes its buttons with it.
  useEffect(() => {
    const target = after.current, list = track.current
    after.current = null
    if (!target || !list) return
    const card = list.querySelector<HTMLElement>('[data-pick="' + target.id + '"]')
    if (target.act === 'show') card?.scrollIntoView({ block: 'nearest' })
    else card?.querySelector<HTMLElement>('[data-act="' + target.act + '"]')?.focus()
  }, [draft])

  const title = pickSetName(pick), id = 'picks-' + pickRowId(pick), device = DEVICES_BY_ID[pick.device]
  // The title carries the variant: the Analog Rytm MKI and MKII share one name.
  const machine = device ? deviceTitle(device) : pick.device
  const all = draft ? pickOptions(pick.device, octatrackIds) : []
  const names = new Map(all.map(option => [option.id, option.name]))
  const name = (moduleId: string) => names.get(moduleId) ?? moduleId
  const options = draft ? all.filter(option => !draft.includes(option.id)) : []
  const profile = pick.username ? profileHref(pick.username) : 'https://github.com/' + pick.login
  const external = pick.username ? {} : { target: '_blank', rel: 'noreferrer' }

  /** One page of whole cards, landing exactly on a card's edge so nothing nudges the row after the glide (the row snaps
   *  only under a finger, see the CSS). The glide is animated here, not by the browser, so it shows even where the system
   *  asks for reduced motion and the browser would jump: the owner chose that for this short slide the visitor starts. */
  function scroll(direction: 1 | -1) {
    const list = track.current
    if (!list) return
    cancelAnimationFrame(glide.current)
    const box = list.getBoundingClientRect(), inset = parseFloat(getComputedStyle(list).scrollPaddingInlineStart) || 0
    const cards = Array.from(list.children, card => card.getBoundingClientRect())
    if (!cards.length) return
    // Measured from where the row is heading if a glide is under way, so quick clicks page on instead of stalling.
    const from = list.scrollLeft, base = glideTarget.current ?? from
    const first = Math.max(0, cards.findIndex(card => card.left - from + base >= box.left - 1))
    const page = Math.max(1, cards.filter(card => card.left >= box.left - 1 && card.right <= box.right + 1).length)
    const index = Math.min(cards.length - 1, Math.max(0, first + direction * page))
    const to = Math.min(list.scrollWidth - list.clientWidth, Math.max(0, cards[index].left - box.left + from - inset))
    const started = performance.now(), duration = 420
    glideTarget.current = to
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / duration), eased = 1 - Math.pow(1 - t, 3)
      list.scrollLeft = from + (to - from) * eased
      if (t < 1) glide.current = requestAnimationFrame(step)
      else glideTarget.current = null
    }
    glide.current = requestAnimationFrame(step)
  }
  function move(index: number, by: 1 | -1) {
    if (!draft || busy || index + by < 0 || index + by >= draft.length) return
    const order = [...draft], moved = order[index]
    order.splice(index, 1)
    order.splice(index + by, 0, moved)
    after.current = { id: moved, act: by < 0 ? 'earlier' : 'later' }
    setDraft(order)
    setSaid(name(moved) + ', ' + (index + by + 1) + ' of ' + order.length)
  }
  function remove(index: number) {
    if (!draft || busy) return
    const order = draft.filter((_, at) => at !== index), neighbour = order[index] ?? order[index - 1]
    if (neighbour) after.current = { id: neighbour, act: 'remove' }
    else adder.current?.focus()
    setDraft(order)
    setSaid(name(draft[index]) + ' removed')
  }
  function add(event: ChangeEvent<HTMLSelectElement>) {
    const value = event.target.value
    if (!value || !draft || draft.length >= MAX_PICKS) return
    after.current = { id: value, act: 'show' }
    setDraft([...draft, value])
    setSaid(name(value) + ' added, ' + (draft.length + 1) + ' of ' + MAX_PICKS)
  }
  async function save() {
    setBusy(true); setError('')
    try { const result = await post<{ device: string; moduleIds: string[]; updatedAt: string }>('/developer/picks', { device: pick.device, moduleIds: [...(draft ?? []), ...pick.hidden].slice(0, MAX_PICKS) }, 'PUT'); onSaved({ ...pick, moduleIds: result.moduleIds, updatedAt: result.updatedAt }); setDraft(null) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Your picks could not be saved.') }
    finally { setBusy(false) }
  }

  return <section className="picks-row" aria-labelledby={id} data-pick-row={pickRowId(pick)}>
    <div className="picks-head">
      <div className="picks-who">
        {/* The picture repeats the heading's link for the pointer; keyboard and screen readers use the heading. */}
        <a className="picks-avatar" href={profile} {...external} tabIndex={-1} aria-hidden="true"><ForumAvatar username={pick.username ?? pick.login} avatar={pick.avatar} /></a>
        <div className="picks-title">
          <h2 id={id}><a href={profile} {...external}>{title}{!pick.username && <span className="sr-only"> (opens in a new tab)</span>}</a></h2>
          <p className="picks-meta">
            <a href={deviceHref(pick.device)}>{machine}</a>
            {!editing && !!ids.length && <span>{ids.length} {ids.length === 1 ? 'module' : 'modules'}</span>}
            {!editing && !!ids.length && pick.updatedAt && <span>Updated <ForumTime value={pick.updatedAt} relative /></span>}
          </p>
        </div>
      </div>
      <div className="picks-actions">
        {draft ? <>
          <button type="button" className="button button-quiet" disabled={busy} onClick={() => { setDraft(null); setError('') }}>Cancel</button>
          <button type="button" className="button button-primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save picks'}</button>
        </> : <>
          {editable && <button ref={opener} type="button" className={pick.moduleIds.length ? 'text-button' : 'button button-quiet'} onClick={() => { setDraft(pick.moduleIds); setSaid('') }}>{pick.moduleIds.length ? 'Edit picks' : 'Choose your picks'}</button>}
          {!!pick.moduleIds.length && <button type="button" className="button button-primary" aria-label={copyLabel.replace('Copy', 'Copy ' + title)} onClick={onCopy}>{copyLabel}</button>}
          {/* At an end an arrow stays focusable (aria-disabled), so a keyboard user is not dropped off it. */}
          {!(edges.start && edges.end) && <span className="picks-arrows">
            <button type="button" className="icon-button" aria-label="Previous picks" aria-disabled={edges.start} onClick={() => { if (!edges.start) scroll(-1) }}><Icon name="back" size={16} /></button>
            <button type="button" className="icon-button picks-turn" aria-label="Next picks" aria-disabled={edges.end} onClick={() => { if (!edges.end) scroll(1) }}><Icon name="back" size={16} /></button>
          </span>}
        </>}
      </div>
    </div>
    {error && <p className="file-error" role="alert">{error}</p>}
    {draft && <div className="picks-editor">
      <label><span className="sr-only">Add a module to {title}</span>
        <select ref={adder} value="" disabled={busy || draft.length >= MAX_PICKS} onChange={add}>
          <option value="">Add a module…</option>
          {options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select>
      </label>
      <span className="picks-count">{draft.length} of {MAX_PICKS}</span>
      <p className="sr-only" role="status">{said}</p>
    </div>}
    {/* The order is the content, so an ordered list; role="list" keeps it one where list-style: none would drop it.
        While editing it is the library's own grid, so every pick and its place is in view. */}
    {ids.length ? <ol ref={track} role="list" className={'picks-list ' + (draft ? 'module-grid' : 'picks-track')}>
      {ids.map((moduleId, index) => <li key={moduleId} className="picks-card" data-pick={moduleId}>
        {/* The library's own card, untouched. Inert while editing: a stray click on it would leave the page and drop the draft. */}
        <div className="picks-card-body" inert={editing}>{renderCard(pick.device, moduleId, () => onBrowse(moduleId))}</div>
        {draft && <div className="picks-card-tools" role="group" aria-label={'Arrange ' + name(moduleId)}>
          <span className="picks-place" aria-hidden="true">{index + 1}</span>
          <button type="button" className="icon-button" data-act="earlier" aria-label={'Move ' + name(moduleId) + ' earlier'} aria-disabled={busy || index === 0} onClick={() => move(index, -1)}><Icon name="back" size={15} /></button>
          <button type="button" className="icon-button picks-turn" data-act="later" aria-label={'Move ' + name(moduleId) + ' later'} aria-disabled={busy || index === ids.length - 1} onClick={() => move(index, 1)}><Icon name="back" size={15} /></button>
          <button type="button" className="icon-button" data-act="remove" aria-label={'Remove ' + name(moduleId)} disabled={busy} onClick={() => remove(index)}><Icon name="close" size={15} /></button>
        </div>}
      </li>)}
    </ol> : <p className="picks-note">{draft ? 'Add the modules you would install first on the ' + (device?.name ?? pick.device) + '.' : 'No picks yet. Only you see this row.'}</p>}
  </section>
}
