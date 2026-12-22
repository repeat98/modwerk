import { useId, type ReactNode } from 'react'
import { Icon } from '../components/Icon'
import './widget-layouts.css'

const choices = [
  ['toolbar', 'Toolbar', 'Open load meters on demand beside the set'],
  ['strip', 'Strip', 'See the set and live readings in one line below search'],
  ['workspace', 'Workspace', 'Group the meters with the instrument in Your workspace'],
  ['sidebar', 'Sidebar', 'Keep the meters above the account menu'],
] as const

export type WidgetLayout = typeof choices[number][0]

export function previewLayout(): WidgetLayout {
  const view = new URLSearchParams(location.search).get('layout')
  return choices.find(([key]) => key === view)?.[0] ?? 'workspace'
}

export function WidgetLayouts({ layout, onChange, drawer, simulated }: {
  layout: WidgetLayout; onChange: (choice: WidgetLayout) => void; drawer: boolean; simulated: boolean
}) {
  const choose = (choice: WidgetLayout) => {
    const url = new URL(location.href)
    url.searchParams.set('layout', choice)
    history.replaceState(history.state, '', url)
    onChange(choice)
  }
  return <div className="widget-layouts" role="group" aria-label="Preview widget layout">
    <span title={simulated ? "Sample sets and simulated load" : "Your own sets and connected instruments"}>Preview</span>
    {choices.map(([key, title, description]) => <button key={key} type="button" aria-pressed={layout === key}
      title={description} onClick={() => choose(key)}>{title}</button>)}
    <span>{drawer && (layout === 'sidebar' || layout === 'workspace') ? 'Open navigation to view' : simulated ? 'Simulated load' : 'Your sets'}</span>
  </div>
}

/** Keep the connected meters mounted while the toolbar is folded. The native popover handles Escape and outside clicks. */
export function ToolbarLoad({ children }: { children: ReactNode }) {
  const id = useId()
  return <div className="toolbar-load-preview">
    <button className="toolbar-load-toggle" type="button" popoverTarget={id} aria-label="Live load" title="Live load">
      <Icon name="wave" size={16} />Load<Icon name="back" size={12} />
    </button>
    <div popover="auto" id={id} className="toolbar-load-detail" onClick={event => {
      if (event.target instanceof Element && event.target.closest('a')) event.currentTarget.hidePopover?.()
    }}>{children}</div>
  </div>
}
