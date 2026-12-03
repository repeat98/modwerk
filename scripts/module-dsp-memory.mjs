// SPDX-License-Identifier: Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
// The DSP memory a module package takes, read from the package bytes as the loader reads them (sdk/runtime/loader/loader.c,
// src/engine/elekloader/module-set.ts checkPackage): its DSP program words, the X/Y words it claims, and per instance its
// state words and the slot's delay buffer it reads. device:price writes it into the price record of the exact package it
// measured (result.dspMemory), modules:check recomputes it from that package, and the module page's memory gauge shows it.

/** Header size by ABI (module-set.ts HEADERS); an ABI before 5 carries no DSP descriptor. */
const HEADERS = { 5: 68, 6: 68, 7: 72, 8: 76, 9: 80, 10: 80 }
/** The most instances one effect can have: a track's FX1 or FX2 on each of the eight tracks, or both. */
const SLOT_INSTANCES = { 1: 8, 2: 8, 3: 16 }
/** A 24-bit DSP word kept in three bytes. */
export const DSP_WORD_BYTES = 3

/** { codeWords, claimWords, stateWords, bufferWords, slots, cores, instances, low, high } in DSP words, or null for a
 *  package with no DSP code. `low` is one instance on one core; `high` is the code on every core that can run it and an
 *  instance in every slot it can take. An engine (ABI 10, DSP code with no slot) runs on the cores its hook entries name,
 *  once, so its low and high are the same. A claim on both cores (core 2) counts twice unless it is in the window both
 *  cores see (at or past 0x30000). */
export function dspMemory(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  if (data.length < 68 || view.getUint32(0) !== 0x4d57524d) throw new Error('not a module package (no MWRM header)')
  const abi = view.getUint16(4)
  if (abi < 5) return null
  if (!HEADERS[abi]) throw new Error('unknown package ABI ' + abi)
  const codeWords = view.getUint32(32), slots = data[39]
  if (!codeWords) return null
  const stateWords = data[47], bufferWords = view.getUint16(48)
  const claimCount = abi >= 9 ? data[78] : 0, entryCount = abi >= 9 ? data[79] : 0
  // Walk to the claims as the loader does: hooks, the image and its relocations, the stock sites, copies and fills.
  const image = view.getUint32(8), imageRelocations = view.getUint32(16), hooks = view.getUint32(20), sites = view.getUint32(24)
  const copies = abi >= 7 ? view.getUint32(68) : 0, fills = abi >= 8 ? view.getUint32(72) : 0
  let end = HEADERS[abi] + 4 * hooks + image + 4 * imageRelocations
  for (let i = 0; i < sites; i++) {
    if (end + 8 > data.length) throw new Error('package too short for its sites')
    const bytes = abi >= 7 ? data[end + 4] & 0x7f : view.getUint16(end + 4)
    const local = abi >= 7 ? data[end + 7] : view.getUint16(end + 6), held = abi >= 7 ? 32 : bytes
    end += 8 + held + bytes + 2 * local
  }
  end += 44 * copies + 12 * fills
  if (end + 12 * claimCount + 8 * entryCount + 4 * codeWords > data.length) throw new Error('package too short for its DSP records')
  const claims = Array.from({ length: claimCount }, (_, i) => ({ core: data[end + 12 * i + 1],
    address: view.getUint32(end + 12 * i + 4), words: view.getUint32(end + 12 * i + 8) }))
  const entriesAt = end + 12 * claimCount
  const claimWords = claims.reduce((sum, claim) => sum + claim.words * (claim.core === 2 && claim.address < 0x30000 ? 2 : 1), 0)
  if (!slots) { // an engine: its hook entries name its cores
    let mask = 0
    for (let i = 0; i < entryCount; i++) mask |= data[entriesAt + 8 * i + 1]
    const cores = (mask & 1) + (mask >> 1 & 1) || 1, total = codeWords * cores + claimWords
    return { codeWords, claimWords, stateWords: 0, bufferWords: 0, slots: 0, cores, instances: 0, low: total, high: total }
  }
  const instances = SLOT_INSTANCES[slots] ?? 8, perInstance = stateWords + bufferWords
  return {
    codeWords, claimWords, stateWords, bufferWords, slots, cores: 2, instances,
    low: codeWords + claimWords + perInstance,
    high: 2 * codeWords + claimWords + instances * perInstance,
  }
}
