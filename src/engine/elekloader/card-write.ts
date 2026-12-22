// SPDX-License-Identifier: GPL-3.0-or-later
// After a sync from the site or device tool: is the kept set on the card yet? modset.c writes it only through its card gate
// (stock_140c.c octamod_log_can_flush: no track or recorder running, the transport rewound by a panel STOP, the card free).
// A set kept while the unit plays is live but not saved: a power cycle brings back the set before it, and every set offer
// meanwhile is refused as busy (loader refusal 5, modset.c's pending save). 11 December 2026, MKII, official 0.8.6: a
// 27-module set kept while playing was lost that way.
//
// The self-test record's card set (`do saved`) keeps reading 7 (SAVED) from an earlier save of the same boot while a newer
// save waits: modset.c sets `pending` when a change is accepted and leaves its result alone. Only the MWVS status (request 36, byte 7:
// bit 4 a save pending, bit 5 its last card write failed; volatile_service.c modwerk_volatile_status) says so live.

/** modset.c's result codes. */
export const CARD_SET = { saved: 7, saveFailed: 8, tooBig: 9 }
export const MWVS_STATUS_REQUEST = 36
export const MWVS_STATUS_BYTES = 212

export interface CardWrite { saving: boolean; failed: boolean }

/** The pending flags from an MWVS status reply, or undefined when there is none to trust (an older base, a refusal). */
export function mwvsPending(bytes: Uint8Array | undefined): CardWrite | undefined {
  if (!bytes || bytes.byteLength !== MWVS_STATUS_BYTES) return undefined
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(0) !== 0x4d575653 || view.getUint8(4) !== 1) return undefined
  const flags = view.getUint8(7)
  return { saving: !!(flags & 16), failed: !!(flags & 32) }
}

/** One look after a sync: 'saved', 'pending', 'failed', 'too-big', or 'unknown' when the unit cannot say. `record` is the
 * self-test record (upload-usb.ts selftest(false): saved, savedCount, live), `pending` mwvsPending's answer, `before` the
 * card set read before the sync: TOO_BIG (modset.c) leaves `pending` alone and stays until a later save, so a 9 read
 * before the sync is an earlier package's and says nothing about this one. */
export function cardWriteVerdict(record: { saved: number; savedCount: number; live: number } | undefined, pending?: CardWrite, before?: number) {
  if (!record) return 'unknown'
  if (record.saved === CARD_SET.tooBig && before !== CARD_SET.tooBig) return 'too-big'
  if (pending?.saving) return pending.failed || record.saved === CARD_SET.saveFailed ? 'failed' : 'pending'
  const matches = record.saved === CARD_SET.saved && record.savedCount === record.live
  // The base says nothing waits: saved if the card set matches, else this sync changed nothing modset.c saves.
  if (pending) return matches ? 'saved' : 'unknown'
  // No pending bit to read (an older base, the service not started): a 7 may be an earlier save's.
  if (record.saved === CARD_SET.saveFailed) return 'failed'
  return matches || record.saved === CARD_SET.tooBig ? 'unknown' : 'pending'
}
