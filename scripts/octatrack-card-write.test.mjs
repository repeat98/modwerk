import { describe, expect, it } from 'vitest'
import { cardWriteNote } from './octatrack-card-write.mjs'

describe('cardWriteNote', () => {
  it('says nothing once the card holds the set', () => {
    expect(cardWriteNote(true)).toBeUndefined()
  })
  it('warns while the write waits for a panel STOP', () => {
    // 11 December 2026: a set kept while playing read card set 1 until the transport stopped, and a power cycle lost it
    expect(cardWriteNote('pending')).toMatch(/not on the card yet.*STOP twice.*card set 7.*refusal 5/)
  })
  it('warns when the card write failed', () => {
    expect(cardWriteNote(false)).toMatch(/card write failed/)
  })
})
