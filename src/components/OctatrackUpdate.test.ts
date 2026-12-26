import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MissingNote, type ProjectNeeds } from './OctatrackUpdate'

const note = (needs: ProjectNeeds) => renderToStaticMarkup(createElement(MissingNote, { needs, onSync: () => {} })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

describe('what the unit’s project needs', () => {
  it('names the missing modules and offers the next available action', () => {
    expect(note({ names: ['E-Verb', 'Tape Echo'], unknown: [], add: () => {} })).toBe('Your project uses 2 modules not on your Octatrack E-Verb Tape Echo Add to set')
    expect(note({ names: [], paused: ['POLY8'], unknown: [] })).toBe('Your project uses 1 module not on your Octatrack POLY8 POLY8 is paused, so you can’t add it for now.')
    expect(note({ names: ['E-Verb'], paused: ['POLY8'], unknown: [], add: () => {} })).toMatch(/uses 2 modules .* paused, .* Add to set$/)
    expect(note({ names: ['E-Verb'], unknown: [] })).toBe('Your project uses 1 module not on your Octatrack E-Verb Sync to Octatrack')
  })
  it('names modules the library does not know, and nothing when nothing is missing', () => {
    expect(note({ names: ['E-Verb'], unknown: ['Foo'] })).toContain('Foo isn’t in the library yet.')
    expect(note({ names: [], unknown: ['Foo', 'Bar'] })).toBe('Your project uses 2 modules not on your Octatrack Foo Bar Foo and Bar aren’t in the library yet.')
    expect(note({ names: [], unknown: [] })).toBe('')
    expect(note({ names: [], unknown: ['modulation'] })).toBe('Your project uses 1 module not on your Octatrack modulation modulation was removed from the library. Your project plays without it.')
  })
})
