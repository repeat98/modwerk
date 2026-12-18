// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest'
import { readDt2InsertPart } from '../elekloader/dt2-effects'
import { FX_LAYOUT5_TAGS, FX_DEV_TAGS, FX_QVERB } from './dt2-fx-slots'
import { parseDt2Ident } from './dt2-link'
import { u32 } from './link-wire'

it('reserves the private receiver only for the complete layout 5 contract', () => {
  const part = (version: number, slots: readonly string[]) =>
    readDt2InsertPart('base', { build: { dt2_inserts: { version, slots, sends: true } } })
  expect(() => part(4, FX_LAYOUT5_TAGS)).toThrow('layout')
  expect(() => part(5, FX_DEV_TAGS)).toThrow('layout')
  expect(part(5, FX_LAYOUT5_TAGS)?.state).toContainEqual({ address: FX_QVERB.code, bytes: FX_QVERB.bytes })
})

it('keeps all pending bits and reports failures including slot 16', () => {
  const status = (state: number) => parseDt2Ident(Uint8Array.from([...new Array(20).fill(0), state].flatMap(u32))).fx
  expect(status(0xc0008000)).toEqual({ pending: 0x8000, failed: 0 })
  expect(status(0xc0100001)).toEqual({ pending: 1, failed: 0x8000 })
  expect(status(0xc0018000)).toEqual({ pending: 0x8000, failed: 1 })
  expect(status(0xc0000000)).toEqual({ pending: 0, failed: 0 })
})
