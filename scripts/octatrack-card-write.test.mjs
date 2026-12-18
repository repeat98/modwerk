import { describe, expect, it } from 'vitest'
import { cardWriteNote, cardWriteVerdict, MWVS_STATUS_BYTES, mwvsPending } from './octatrack-card-write.mjs'

const status = flags => { const b = new Uint8Array(MWVS_STATUS_BYTES); b.set([0x4d, 0x57, 0x56, 0x53, 1, 0, 0, flags]); return b }
const record = (saved, savedCount = 26, live = 26) => ({ saved, savedCount, live })

describe('mwvsPending', () => {
  it('reads the pending and failed bits', () => {
    expect(mwvsPending(status(8))).toEqual({ saving: false, failed: false })
    expect(mwvsPending(status(8 | 16))).toEqual({ saving: true, failed: false })
    expect(mwvsPending(status(8 | 16 | 32))).toEqual({ saving: true, failed: true })
  })
  it('trusts no other reply', () => {
    expect(mwvsPending(undefined)).toBeUndefined()
    expect(mwvsPending(new Uint8Array(8))).toBeUndefined()
    const wrong = status(16); wrong[0] = 0; expect(mwvsPending(wrong)).toBeUndefined()
  })
})

describe('cardWriteVerdict', () => {
  it('is saved only when the record says 7 and nothing is pending', () => {
    expect(cardWriteVerdict(record(7), { saving: false, failed: false })).toBe('saved')
  })
  it('sees a pending Keep behind an earlier save of the same boot', () => {
    // the record keeps 7 from the earlier save: only MWVS bit 4 says the new set waits
    expect(cardWriteVerdict(record(7), { saving: true, failed: false })).toBe('pending')
  })
  it('waits while the first Keep after a start is unsaved', () => {
    // 11 December 2026: kept while playing, the record read card set 1 (restored at this start)
    expect(cardWriteVerdict(record(1), { saving: true, failed: false })).toBe('pending')
    expect(cardWriteVerdict(record(1), undefined)).toBe('pending')
  })
  it('says when the write failed or cannot happen', () => {
    expect(cardWriteVerdict(record(8), { saving: true, failed: true })).toBe('failed')
    expect(cardWriteVerdict(record(9), undefined)).toBe('too-big')
  })
  it('ignores a TOO_BIG left from an earlier Keep of the same start', () => {
    expect(cardWriteVerdict(record(9), { saving: true, failed: false }, 9)).toBe('pending')
    expect(cardWriteVerdict(record(9), { saving: false, failed: false }, 9)).toBe('unknown')
    expect(cardWriteVerdict(record(9), { saving: false, failed: false }, 7)).toBe('too-big')
  })
  it('does not wait for a save the base says is not pending', () => {
    expect(cardWriteVerdict(record(1), { saving: false, failed: false })).toBe('unknown')
    expect(cardWriteVerdict(record(7, 25, 26), { saving: false, failed: false })).toBe('unknown')
  })
  it('does not claim what it cannot see', () => {
    expect(cardWriteVerdict(undefined, undefined)).toBe('unknown') // no SELFTEST
    expect(cardWriteVerdict(record(7), undefined)).toBe('unknown') // 7 without the pending bit proves nothing
  })
})

describe('cardWriteNote', () => {
  it('names each outcome', () => {
    expect(cardWriteNote('saved')).toBe('saved to the card')
    expect(cardWriteNote('pending')).toMatch(/not on the card yet.*STOP.*refusal 5/)
    expect(cardWriteNote('failed')).toMatch(/card write failed/)
    expect(cardWriteNote('too-big')).toMatch(/too big/)
    expect(cardWriteNote('unknown')).toMatch(/could not tell/)
  })
})
