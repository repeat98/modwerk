// SPDX-License-Identifier: GPL-3.0-or-later
// Whether two base images carry the same firmware (base-publish.mjs): the deciphered container's seed, header, operating
// system and tail, all but the 10-character label in header bytes 8-17 (src/engine/elek.ts encodeContainer's version).
// The label changed when the base moved to Modwerk's own core (ELEKLOADER, then MODWERK), and the cipher chains every
// word after it, so the same firmware with another label has another SHA-256 from byte 20 on.
import { decodeFirmware } from '../src/engine/elek.ts'

const LABEL = [8, 18]
const label = header => new TextDecoder().decode(header.subarray(...LABEL)).trim()
const equal = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i])

/** { same, labels: [hosted, built] }: same when nothing but the label differs. */
export function sameFirmware(hosted, built) {
  const a = decodeFirmware(hosted), b = decodeFirmware(built)
  const same = a.seed === b.seed && equal(a.header.subarray(0, LABEL[0]), b.header.subarray(0, LABEL[0]))
    && equal(a.mainOs, b.mainOs) && equal(a.tail, b.tail)
  return { same, labels: [label(a.header), label(b.header)] }
}
