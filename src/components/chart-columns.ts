import type { KeyboardEvent } from 'react'

/** The column a roving-focus bar chart moves to for this key (Arrow Left/Right, Home, End), or null for any other key.
 * Shared by the admin statistics charts and the Stability page. */
export function nextColumn(key: string, index: number, count: number): number | null {
  return key === 'ArrowRight' ? Math.min(index + 1, count - 1) : key === 'ArrowLeft' ? Math.max(index - 1, 0)
    : key === 'Home' ? 0 : key === 'End' ? count - 1 : null
}

/** Handles a column's key press: selects the next column and moves focus to its button (a sibling in the same row). */
export function columnKeyDown(event: KeyboardEvent<HTMLElement>, index: number, count: number, select: (index: number) => void) {
  const next = nextColumn(event.key, index, count)
  if (next === null) return
  event.preventDefault()
  select(next)
  ;(event.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus()
}

/** A line through `values` at column centres (one SVG unit per column, 0-100 high), broken where a value is missing;
 * a value with no neighbour is drawn as a dot. */
export function columnPath(values: (number | null)[], max: number) {
  let path = '', joined = false
  values.forEach((value, index) => {
    if (value == null) { joined = false; return }
    const y = 100 - Math.min(value, max) / max * 100
    path += (joined ? 'L' : 'M') + (index + .5) + ',' + y.toFixed(2) + ' '
    if (!joined && values[index + 1] == null) path += 'l0.01,0 '
    joined = true
  })
  return path.trim()
}
