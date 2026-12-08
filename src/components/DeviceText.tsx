import { Fragment } from 'react'
import './device-text.css'

/** All-caps words that are common abbreviations, not labels printed on the unit. */
const NOT_LABELS = new Set(['USB', 'CPU', 'DSP', 'MIDI', 'OS', 'RAM', 'SD', 'CF', 'LFO', 'BPM', 'MKI', 'MKII', 'MK1', 'MK2', 'UI', 'PC', 'DAW', 'LED', 'OK', 'AND', 'LCD', 'FAQ', 'ID', 'URL', 'PDF', 'WAV', 'AIFF', 'MP3', 'API', 'MCP', 'CC', 'NRPN'])
const TOKEN = String.raw`\b(?=[A-Z0-9]{2,}\b)[0-9]*[A-Z][A-Z0-9]*\b`
// A run of labels joined by single spaces or a " › " / " > " menu path is one label; a run of abbreviations only ("USB MIDI") stays prose, one beside a label ("USB AUDIO") is part of it.
const LABEL = new RegExp(`${TOKEN}(?:(?: | › | > )${TOKEN})*`, 'g')
const URL_PATTERN = /(https?:\/\/\S+)/

export type DeviceTextPart = string | { label: string }

/** Splits plain text into prose and on-device labels such as "FX1 SETUP" or "PROJ › MODWERK"; URLs stay prose. */
export function deviceTextParts(text: string): DeviceTextPart[] {
  const parts: DeviceTextPart[] = []
  const push = (prose: string) => { if (!prose) return; if (typeof parts.at(-1) === 'string') parts[parts.length - 1] += prose; else parts.push(prose) }
  text.split(URL_PATTERN).forEach((segment, index) => {
    if (index % 2) { push(segment); return }
    let last = 0
    for (const match of segment.matchAll(LABEL)) {
      if (match[0].split(/ › | > | /).every(word => NOT_LABELS.has(word))) continue
      push(segment.slice(last, match.index))
      parts.push({ label: match[0] })
      last = match.index + match[0].length
    }
    push(segment.slice(last))
  })
  return parts
}

/** Caption text with the instrument's own buttons, pages and menu items set like its screen. */
export function DeviceText({ text }: { text: string }) {
  return <>{deviceTextParts(text).map((part, index) => typeof part === 'string' ? <Fragment key={index}>{part}</Fragment> : <kbd key={index} className="device-label">{part.label}</kbd>)}</>
}
