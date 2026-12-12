// SPDX-License-Identifier: GPL-3.0-or-later
export { CARD_SET, MWVS_STATUS_REQUEST, MWVS_STATUS_BYTES, mwvsPending, cardWriteVerdict } from '../src/engine/elekloader/card-write.ts'

/** What to print for a verdict. */
export function cardWriteNote(verdict) {
  switch (verdict) {
    case 'saved': return 'kept on the card'
    case 'too-big': return 'not on the card: the kept set is live but too big for the card file (modset.c TOO_BIG); it will not come back after a power cycle.'
    case 'failed': return 'not on the card yet: the card write failed and the base retries it every ten seconds. Until it lands, a power cycle brings back the set before it.'
    case 'pending': return 'not on the card yet: the unit writes the kept set only once nothing plays. Press STOP on the unit (twice if a track or ' +
      'recorder still runs) and disarm any recorder; a power cycle before the write brings back the set before it, and every set offer meanwhile ' +
      'is refused as busy (loader refusal 5).'
    default: return 'could not tell whether the kept set reached the card (this base does not report a pending save, or the read failed): ' +
      'stop the unit with a panel STOP before a power cycle.'
  }
}
