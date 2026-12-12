// SPDX-License-Identifier: GPL-3.0-or-later
// After a Keep from the device tool: is the kept set on the card yet? modset.c writes it only through its card gate
// (stock_140c.c octamod_log_can_flush: no track or recorder running, the transport rewound by a panel STOP, the card free).
// A set kept while the unit plays is live but not saved: a power cycle brings back the set before it, and every set offer
// meanwhile is refused as busy (loader refusal 5, modset.c's pending save). 11 December 2026, MKII, official 0.8.6: a
// 27-module set kept while playing was lost that way.
//
// The self-test record's card set (`do saved`) keeps reading 7 (SAVED) from an earlier save of the same boot while a newer
// Keep waits: modset.c sets `pending` at a Keep and leaves its result alone. Only the MWVS status (request 36, byte 7:
// bit 4 a save pending, bit 5 its last card write failed; volatile_service.c modwerk_volatile_status) says so live.

/** modset.c's result codes. */
export const CARD_SET = { saved: 7, saveFailed: 8, tooBig: 9 }
export const MWVS_STATUS_REQUEST = 36
export const MWVS_STATUS_BYTES = 212

/** The pending flags from an MWVS status reply, or undefined when there is none to trust (an older base, a refusal). */
export function mwvsPending(bytes) {
  if (!bytes || bytes.byteLength !== MWVS_STATUS_BYTES) return undefined
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(0) !== 0x4d575653 || view.getUint8(4) !== 1) return undefined
  const flags = view.getUint8(7)
  return { saving: !!(flags & 16), failed: !!(flags & 32) }
}

/** One look after a Keep: 'saved', 'pending', 'failed', 'too-big', or 'unknown' when the unit cannot say. `record` is the
 * self-test record (upload-usb.ts selftest(false): saved, savedCount, live), `pending` mwvsPending's answer, `before` the
 * card set read before the Keep: TOO_BIG (modset.c) leaves `pending` alone and stays until a later save, so a 9 read
 * before the Keep is an earlier package's and says nothing about this one. */
export function cardWriteVerdict(record, pending, before) {
  if (!record) return 'unknown'
  if (record.saved === CARD_SET.tooBig && before !== CARD_SET.tooBig) return 'too-big'
  if (pending?.saving) return pending.failed || record.saved === CARD_SET.saveFailed ? 'failed' : 'pending'
  const matches = record.saved === CARD_SET.saved && record.savedCount === record.live
  // The base says nothing waits: saved if the card set matches, else this Keep changed nothing modset.c saves.
  if (pending) return matches ? 'saved' : 'unknown'
  // No pending bit to read (an older base, the service not started): a 7 may be an earlier save's.
  if (record.saved === CARD_SET.saveFailed) return 'failed'
  return matches || record.saved === CARD_SET.tooBig ? 'unknown' : 'pending'
}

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
