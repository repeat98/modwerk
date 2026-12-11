// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { encodeFirmware } from '../src/engine/elek.ts'
import { sameFirmware } from './base-image-match.mjs'

// A made-up container: no firmware content, only the shape encodeFirmware takes.
const stock = (seed = 0x2f1349d2) => ({ header: new Uint8Array([...new TextEncoder().encode('ELEK0178'), ...new Array(10).fill(32)]), tail: new Uint8Array([1, 2, 3, 4]), seed, mainOs: new Uint8Array(0) })
const os = (salt = 0) => Uint8Array.from({ length: 4096 }, (_, i) => (i * 31 + salt) & 0xff)

describe('the same firmware under another container label', () => {
  it('is the same, though the images differ from the label on', () => {
    const hosted = encodeFirmware(stock(), os(), 'ELEKLOADER'), built = encodeFirmware(stock(), os(), '   MODWERK')
    expect(hosted).not.toEqual(built)
    expect(sameFirmware(hosted, built)).toEqual({ same: true, labels: ['ELEKLOADER', 'MODWERK'] })
  })
  it('is not the same when the operating system, the seed or the tail differs', () => {
    const hosted = encodeFirmware(stock(), os(), 'ELEKLOADER')
    expect(sameFirmware(hosted, encodeFirmware(stock(), os(1), 'ELEKLOADER')).same).toBe(false)
    expect(sameFirmware(hosted, encodeFirmware(stock(0x12345678), os(), 'ELEKLOADER')).same).toBe(false)
    expect(sameFirmware(hosted, encodeFirmware({ ...stock(), tail: new Uint8Array([9]) }, os(), 'ELEKLOADER')).same).toBe(false)
  })
  it('is not the same when the header outside the label differs', () => {
    const other = stock(); other.header.set(new TextEncoder().encode('0179'), 4)
    expect(sameFirmware(encodeFirmware(stock(), os(), 'ELEKLOADER'), encodeFirmware(other, os(), 'ELEKLOADER')).same).toBe(false)
  })
})
