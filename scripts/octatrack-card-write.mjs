// SPDX-License-Identifier: GPL-3.0-or-later
// After a Keep from the device tool: is the kept set on the card yet? modset.c writes it only through its card gate
// (stock_140c.c octamod_log_can_flush: no track or recorder running, the transport rewound by a panel STOP, the card free).
// A set kept while the unit plays is live but not saved: a power cycle brings back the set before it, and every set offer
// meanwhile is refused as busy (loader refusal 5, modset.c's pending save). 11 December 2026, MKII, official 0.8.6: a
// 27-module set kept while playing was lost that way. The site says so after its own Keep (selftest.ts waitUntilSaved).

/** What to say after a Keep, from waitUntilSaved's answer: undefined once the card holds the set. */
export function cardWriteNote(saved) {
  if (saved === true) return undefined
  if (saved === false) return 'The kept set is live, but the card write failed (the base retries it every ten seconds): it will not come back after a power cycle until `npm run device -- do saved` reads card set 7.'
  return 'The kept set is live, but not on the card yet: the unit writes it only once nothing plays. Press STOP twice on the unit and ' +
    'disarm any recorder, then check that `npm run device -- do saved` reads card set 7 before a power cycle, which would otherwise bring ' +
    'back the set before it. Until then every set offer is refused as busy (loader refusal 5).'
}
