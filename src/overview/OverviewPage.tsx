import { useState } from 'react'
import { BETA_JOIN_MACHINES, betaJoinButton, type BetaPlaces } from '../community/beta-join'
import { Icon } from '../components/Icon'
import { DeviceImage, MachinePhotoCredits } from '../devices/DeviceImage'
import { DEVICE_STEPS, deviceSteps } from '../devices/registry'
import { INDEPENDENCE_NOTICE } from '../firmware-notices'
import { assetUrl } from '../hosting'
import type { Overview, OverviewKind, OverviewMachine } from './overview'
import './overview.css'

// short: the label in the phone's segmented control.
const FILTERS: { id: OverviewKind | 'all'; label: string; short: string }[] = [{ id: 'all', label: 'All', short: 'All' }, { id: 'mods', label: 'Mods available', short: 'Mods' }, { id: 'research', label: 'Research started', short: 'Research' }, { id: 'open', label: 'No research yet', short: 'Open' }]

// One short phrase per machine: its modules, or how far the research has come.
function stateLabel(machine: OverviewMachine) {
  if (machine.count) return machine.count + (machine.count === 1 ? ' module' : ' modules') + (machine.device.status === 'preview' ? ' in preview' : '')
  return machine.kind === 'research' ? machine.stepsDone + ' of ' + deviceSteps(machine.device).length + ' steps' : 'No research yet'
}

// The landing page: every machine as one tile, and where the machines without mods begin, an invitation to build the first one.
export function OverviewPage({ overview, betaAccess = false, betaPlaces }: { overview: Overview; betaAccess?: boolean; betaPlaces?: BetaPlaces | null }) {
  const [filter, setFilter] = useState<OverviewKind | 'all'>('all')
  const count = (id: OverviewKind | 'all') => id === 'all' ? overview.machines.length : overview.machines.filter(machine => machine.kind === id).length
  const shown = overview.machines.filter(machine => filter === 'all' || machine.kind === filter)
  return <div className="overview-page">
    <header className="overview-heading">
      <div>
        <h1>Choose your machine</h1>
        <p><b>{overview.modules}</b> modules by <b>{overview.creators}</b> developers</p>
      </div>
      <div className="overview-chips" role="group" aria-label="Show machines">{FILTERS.map(item => <button key={item.id} type="button" className={'overview-chip is-' + item.id} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}><span className="overview-chip-label">{item.label}</span>{item.short !== item.label && <span className="overview-chip-short" aria-hidden="true">{item.short}</span>}<small>{count(item.id)}</small></button>)}</div>
    </header>
    <div className="machine-grid">
      {shown.filter(machine => machine.kind === 'mods').map(machine => <MachineTile key={machine.device.id} machine={machine} betaAccess={betaAccess} betaPlaces={betaPlaces} />)}
      {filter !== 'research' && filter !== 'open' && <DevelopTile machines={overview.machines.filter(machine => machine.count).map(machine => machine.device.name)} />}
      {shown.filter(machine => machine.kind !== 'mods').map(machine => <MachineTile key={machine.device.id} machine={machine} />)}
      {(filter === 'all' || filter === 'open') && <><FridgeTile /><AddMachineTile /></>}
    </div>
    <details className="overview-breakdown">
      <summary>Modules by category</summary>
      <ul>{overview.categories.map(item => <li key={item.category}><b>{item.count}</b> {item.label}</li>)}</ul>
    </details>
    <MachinePhotoCredits />
    <aside className="overview-project-notice" aria-label="Project independence">
      <p>{INDEPENDENCE_NOTICE}</p>
      <a href={assetUrl('licenses/THIRD_PARTY_NOTICES.html')} target="_blank" rel="noreferrer">Copyright &amp; licence notices</a>
    </aside>
  </div>
}

// Building a module for the machines that have mods, in three plain steps. It sits right after those machines.
function DevelopTile({ machines }: { machines: string[] }) {
  return <a className="overview-tile is-develop" href="#submit">
    <span className="overview-art">
      <span className="overview-waiting"><strong>Build your own mod</strong><small>{machines.join(' · ')}</small></span>
      <span className="overview-pitch">Describe your idea, paste the starter prompt into your AI assistant, build it together.</span>
    </span>
    <div className="overview-tile-body">
      <div className="overview-tile-line"><h2 className="overview-tile-name">Start developing</h2><Icon name="plus" size={16} /></div>
    </div>
  </a>
}

// The last tile: Modwerk is not limited to the machines above, whichever company makes the instrument.
function AddMachineTile() {
  return <a className="overview-tile is-develop is-add-machine" href="#forum?category=requests">
    <span className="overview-art">
      <span className="overview-waiting"><strong>Add your machine</strong><small>Any instrument · any maker</small></span>
      <span className="overview-pitch">Not only Elektron. Suggest the instrument you want to mod and help open its firmware.</span>
    </span>
    <div className="overview-tile-body">
      <div className="overview-tile-line"><h2 className="overview-tile-name">Suggest a machine</h2><Icon name="plus" size={16} /></div>
    </div>
  </a>
}

// A temporary easter egg after the last machine: the Elektron Fridge, locked like every machine without mods.
function FridgeTile() {
  return <article className="overview-tile is-locked is-open">
    <a className="overview-art" href="#forum?category=requests" aria-label="Help unfreeze: Elektron Fridge" onClick={() => { void new Audio(import.meta.env.BASE_URL + 'machines/elektron-fridge.m4a').play().catch(() => {}) }}>
      <img className="device-photo is-cutout" src={import.meta.env.BASE_URL + 'machines/elektron-fridge.webp'} alt="" loading="lazy" decoding="async" />
      <span className="overview-lock" aria-hidden="true"><Icon name="lock" size={22} /></span>
      <span className="overview-cta" aria-hidden="true"><span><Icon name="plus" size={15} />Help unfreeze</span></span>
    </a>
    <div className="overview-tile-body">
      <div className="overview-tile-line"><h2 className="overview-tile-name">Elektron Fridge</h2><span className="overview-state">No research yet</span></div>
      <span className="overview-ladder" aria-hidden="true">{DEVICE_STEPS.map(step => <i key={step.id} />)}</span>
    </div>
  </article>
}

function MachineTile({ machine, betaAccess, betaPlaces }: { machine: OverviewMachine; betaAccess?: boolean; betaPlaces?: BetaPlaces | null }) {
  const { device } = machine, variants = device.variants?.join(' · ')
  // Without mods the machine is locked: its picture starts the work (the first mod once it has a core, otherwise unlocking it,
  // which needs programming experience), its name opens the research page.
  if (!machine.count) {
    const action = machine.coreReady ? 'Build the first mod' : 'Help unlock'
    return <article className={'overview-tile is-locked is-' + machine.kind}>
    <a className="overview-art" href={machine.developHref} aria-label={action + ': ' + device.name + (variants ? ' ' + variants : '') + (machine.coreReady ? '' : ', programming experience needed')}>
      <DeviceImage device={device} />
      <span className="overview-lock" aria-hidden="true"><Icon name="lock" size={22} /></span>
      <span className="overview-cta" aria-hidden="true"><span><Icon name="plus" size={15} />{action}</span>{!machine.coreReady && <small>Programming experience needed</small>}</span>
    </a>
    <div className="overview-tile-body">
      <div className="overview-tile-line">
        <h2 className="overview-tile-name"><a href={machine.href}>{device.name}</a>{variants && <small>{variants}</small>}</h2>
        <span className="overview-state">{stateLabel(machine)}</span>
      </div>
      <span className="overview-ladder" aria-hidden="true">{deviceSteps(device).map(step => <i key={step.id} className={'is-' + (device.steps[step.id] ?? 'open')} title={step.title + (device.steps[step.id] === 'done' ? ': done' : device.steps[step.id] === 'started' ? ': started' : '')} />)}</span>
    </div>
  </article>
  }
  const tile = <a className={'overview-tile is-' + machine.kind + ' is-' + device.status} href={machine.href}>
    <span className="overview-art"><DeviceImage device={device} /></span>
    <div className="overview-tile-body">
      <div className="overview-tile-line">
        <h2 className="overview-tile-name">{device.name}{variants && <small>{variants}</small>}</h2>
        <span className="overview-state" title={machine.categories.map(item => item.count + ' ' + item.label).join(' · ')}>{stateLabel(machine)}</span>
      </div>
    </div>
  </a>
  if (!BETA_JOIN_MACHINES.includes(device.id)) return tile
  // The app sends null until it knows availability. A standalone overview without
  // an availability reader leaves the final check to the invitation page.
  const join = betaJoinButton(betaPlaces ?? null, device.name)
  return <div className="overview-beta-tile">
    {tile}
    {betaAccess ? <span className="overview-beta-sticker is-member"><Icon name="check" size={15} /> Beta</span>
      : betaPlaces === null ? <span className="overview-beta-sticker is-pending">Beta</span>
      : join.href ? <a className="overview-beta-sticker" href={join.href} aria-label={'Join Beta for ' + device.name} title={join.label}>Join Beta</a>
      : <span className="overview-beta-sticker is-full" title={join.label}>Beta full</span>}
  </div>
}
