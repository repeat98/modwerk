import { useState } from 'react'
import { percent } from '../config/octatrack-load'
import { Icon } from './Icon'

/** Like Status, readings are in tenths of a percent. A pedal's declared DSP has its own scale. */
export interface LoadItem {
  title: string
  label?: string
  value?: number | null
  maximum?: number
  warning?: 'near' | 'over'
}

export function LoadWidget({ name, href, items, note, dropped }: {
  name: string; href: string; items: LoadItem[]; note?: string; dropped?: boolean
}) {
  const [collapsed, setCollapsed] = useState(false)
  const warning = items.some(item => item.warning)
  const expanded = !collapsed || warning
  const summary = items.map(({ title, label, value, maximum }) =>
    `${label ?? title} ${maximum && value != null ? Math.round(value / 10) + ' of ' + maximum / 10 : percent(value)}`).join(', ')
  const live = items.some(item => item.value != null)
  return <section className="machine-widget load-panel" aria-label={name + ' load'}>
    <button className="widget-heading" type="button" aria-expanded={expanded} disabled={warning}
      onClick={() => setCollapsed(!collapsed)} title={warning ? note : expanded ? 'Collapse meters' : 'Show meters'}>
      <span className={'status-dot' + (live ? ' verified' : '')} />{name} load
      <Icon name="back" size={15} />
    </button>
    <a className={'load-widget' + (warning ? ' is-near' : '')} href={href}
      aria-label={`${name} load: ${summary}.${dropped ? ' Dropping sound.' : ''} Open Status.`}
      title={note ?? (live ? 'Live load. Opens Status.' : 'Waiting for a fresh reading.')}>
      <span className="widget-status"><span>Status</span><Icon name="arrow" size={16} /></span>
      {expanded && <span className="load-meters" aria-hidden="true">
        {items.map(({ title, value, maximum, warning }) => {
          const segments = Math.min(20, Math.round(20 * (value ?? 0) / (maximum ?? 1000)))
          return <span key={title} className={'load-widget-item' + (warning ? ' is-' + warning : '')}>
            <span className="load-widget-label">{warning && <Icon name="warn" size={13} />}{title}</span>
            <strong className={maximum ? 'load-ratio' : undefined}>{value == null ? '—' : Math.round(value / 10) + (maximum ? '/' + maximum / 10 : '%')}</strong>
            <span className="load-widget-bar">{Array.from({ length: 20 }, (_, i) => <span key={i} className={i < segments ? 'is-lit' : undefined} />)}</span>
          </span>
        })}
      </span>}
      {warning && <span className="load-warning">{dropped ? 'Dropping sound' : 'CPU limit reached'}</span>}
    </a>
  </section>
}
