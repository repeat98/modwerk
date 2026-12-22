// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { newConfiguration } from '../config/workspace'
import { UploadCommand } from '../engine/elekloader/upload-wire'
import { DT2_BASE_VERSION, DT2_RUN } from '../engine/elektron/dt2-base'
import { DT2_PACKAGES, dt2Inventory } from '../engine/elektron/dt2-module-set'
import { Dt2Link } from '../engine/elektron/dt2-unit-link'
import { LINK_HEADER, pack7, u32, unpack7 } from '../engine/elektron/link-wire'
import { mcUploadBase } from '../engine/elektron/mc-link'
import type { MidiIn, MidiOut } from '../engine/elektron/os-upgrade-midi'
import { sha } from '../engine/elektron/bytes'
import { controller } from '../engine/test-fixtures/upload-controller'
import { Dt2Hub } from './Dt2Hub'
import { DT2_SYNC } from './sync-machine'

const trackNames = DT2_PACKAGES.find(row => row.id === 'track-names')!
const chordArp = DT2_PACKAGES.find(row => row.id === 'chord-arp')!
const target = { ...newConfiguration('Test set'), device: 'digitakt-ii' as const, moduleIds: [trackNames.id, chordArp.id] }
const version = DT2_BASE_VERSION.split('.').reduce((n, digit) => n * 256 + Number(digit), 0)
const IDENT = 0x01, LOAD = 0x23, UPLOAD = 0x30, MODS = 0x33, SET = 0x35

function simulatedUnit(restoreBeforeDrop: boolean, candidateHasHashes: boolean, mode: 'disconnect' | 'same ports' | 'batch' = 'disconnect') {
  // A batch starts empty. Saving Track Names advances the generation before Chord Arp is sent.
  let hasTrackNames = mode !== 'batch'
  const first = new Uint8Array(64)
  new DataView(first.buffer).setUint32(28, Number.parseInt(trackNames.module, 16))
  const trackDigest = mode === 'batch' ? sha(first) : trackNames.sha256
  const unit = controller(0), name = 'Digitakt II'
  const access = { inputs: new Map<string, MidiIn>(), outputs: new Map<string, MidiOut>() }
  const commands: number[] = [], uploads: number[] = []
  const data = new Uint8Array(64)
  new DataView(data.buffer).setUint32(28, Number.parseInt(chordArp.module, 16))
  const candidateDigest = sha(data)
  const attach = (miss?: number) => {
    const input: MidiIn = { id: 'i', name, onmidimessage: null }
    const output: MidiOut = { id: 'o', name, async send(data) {
      const cmd = data[7]
      commands.push(cmd)
      if (cmd === miss) { miss = undefined; return }
      const candidate = ['pending', 'trial'].includes(unit.state.phase)
      const stored = mode !== 'batch' ? 0x010106 : hasTrackNames ? 0x020106 : 0x010006
      const modules = hasTrackNames ? [trackNames] : []
      if (candidate) modules.push(hasTrackNames ? chordArp : trackNames)
      let body: number[] | null = null
      if (cmd === IDENT) body = [1, 1, 0, Math.floor(Date.now() / 100), ...Array(8).fill(0),
        modules.length, 0, 0, 0, DT2_RUN.crc, DT2_RUN.bytes, stored, version, 0xe0000000].flatMap(u32)
      if (cmd === MODS) {
        // The production client asks past the last slot, so this page carries counters and no names.
        const bytes = new Uint8Array(20)
        new DataView(bytes.buffer).setUint32(12, modules.length)
        bytes.set([0x4d, 0x57, 0x49, 0], 16)
        body = pack7(bytes)
      }
      if (cmd === SET) {
        const bytes = new Uint8Array(8 + modules.length * 24), view = new DataView(bytes.buffer)
        view.setUint32(0, modules.length); view.setUint32(4, stored)
        for (const [i, mod] of modules.entries()) {
          const offset = 8 + i * 24
          view.setUint32(offset, Number.parseInt(mod.module, 16))
          bytes.set([1, 1], offset + 4)
          const digest = mod === chordArp ? candidateDigest : trackDigest
          if (!candidate || candidateHasHashes) bytes.set(Buffer.from(digest.slice(0, 32), 'hex'), offset + 8)
        }
        body = pack7(bytes)
      }
      if (cmd === UPLOAD) {
        const frame = unpack7(Uint8Array.from(data.slice(8, -1))), action = frame[7]
        uploads.push(action)
        if (action === UploadCommand.rollback) {
          if (restoreBeforeDrop) await unit.transport.exchange(frame)
          if (mode !== 'same ports') {
            access.inputs.clear()
            access.outputs.clear()
          }
          return
        }
        if (action === UploadCommand.accept) {
          unit.state.phase = 'ready'
          hasTrackNames = true
        }
        const reply = await unit.transport.exchange(frame)
        // Interrupt only Chord Arp, after publishing but before the automatic save.
        if (hasTrackNames && action === UploadCommand.leave && unit.state.phase === 'trial') link.cancel()
        reply.set(Buffer.from(mcUploadBase(DT2_RUN.crc), 'hex'), 48)
        body = pack7(reply)
      }
      input.onmidimessage?.({ data: Uint8Array.from([
        ...LINK_HEADER, data[6], cmd | 0x40, body ? 0 : 2, ...body ?? [], 0xf7,
      ]) })
    } }
    access.inputs.set('i', input)
    access.outputs.set('o', output)
  }
  const link = new Dt2Link(async () => access)
  attach()
  return { link, first, data, commands, uploads, attach, expireTransfer: () => { unit.state.phase = 'normal' } }
}

function statusPage(link: Dt2Link) {
  const noop = () => {}
  return renderToStaticMarkup(h(Dt2Hub, { view: 'status', link, sets: [target], header: null, grid: null,
    onSelect: noop, onSync: noop, onInstall: noop, onNew: noop, onSetAction: noop }))
}

afterEach(() => vi.useRealTimers())

it.each([
  { restore: false, miss: undefined, hashes: true },
  { restore: false, miss: undefined, hashes: false },
  { restore: true, miss: undefined },
  { restore: true, miss: IDENT },
  { restore: true, miss: SET },
])('recovers from USB loss during automatic recovery (restored: $restore, missed command: $miss, candidate hashes: $hashes)', async ({ restore, miss, hashes = true }) => {
  vi.useFakeTimers()
  const { link, data, commands, uploads, attach, expireTransfer } = simulatedUnit(restore, hashes)
  await link.connect()
  expect(DT2_SYNC.review(target, dt2Inventory(link.kept()!), link.getState().identity).changes?.add).toEqual([chordArp.id])
  const sync = link.installModules(target.name, [{ module: chordArp.id, data }])
  await vi.advanceTimersByTimeAsync(2100)
  await sync

  // The host lost the reply in both cases. There is nothing to infer about the unit yet.
  expect(uploads.filter(action => action === UploadCommand.rollback)).toHaveLength(1)
  expect(statusPage(link)).toContain('Save unconfirmed')
  expect(statusPage(link)).toContain('Last confirmed set')
  expect(statusPage(link)).toContain('Track Names')
  const sentBeforeReconnect = [...uploads]
  commands.length = 0
  attach(miss)
  if (miss !== undefined) {
    const retry = link.retry()
    await vi.advanceTimersByTimeAsync(2100)
    await retry
    if (miss === IDENT) expect(commands).toEqual([IDENT])
    expect(statusPage(link)).toContain('Save unconfirmed')
    expect(statusPage(link)).toContain('Last confirmed set')
    expect(statusPage(link)).toContain('Reconnect')
    expect(link.kept()?.map(mod => mod.id)).toEqual([trackNames.module])
    commands.length = 0
  }

  await link.retry()
  expect(commands).toEqual([IDENT, LOAD, SET, MODS, IDENT])
  expect(uploads).toEqual(sentBeforeReconnect)
  expect(link.reading()?.modules?.active).toBe(restore ? 1 : 2)
  if (!hashes) expect(link.kept()?.every(mod => !mod.sha)).toBe(true)
  expect(link.kept()?.filter(mod => mod.live).map(mod => mod.id)).toEqual(
    restore ? [trackNames.module] : [trackNames.module, chordArp.module])
  const html = statusPage(link)
  expect(html).toContain(restore ? 'Previous set restored' : 'The running modules haven’t been saved')
  expect(html).not.toContain('Last confirmed set')
  const review = DT2_SYNC.review(target, dt2Inventory(link.kept()!), link.getState().identity)
  if (restore) expect(review.changes?.add).toEqual([chordArp.id])
  else {
    expect(review).toMatchObject({ needsSync: false, problem: expect.any(Error) })
    // Losing contact again must show the pre-sync reading, never the unsaved set as confirmed.
    expireTransfer()
    attach(IDENT)
    const retry = link.retry()
    await vi.advanceTimersByTimeAsync(2100)
    await retry
    const page = document.createElement('div')
    page.innerHTML = statusPage(link)
    const modules = page.querySelector('.hub-cell-history')?.textContent
    expect(modules).toContain('Last confirmed set')
    expect(modules).toContain('Track Names')
    expect(modules).not.toContain('Chord Arp')
    await link.retry()
    expect(statusPage(link)).toContain('Previous set restored')
    expect(uploads).toEqual(sentBeforeReconnect)
  }
})

it('checks interrupted recovery on the first successful read with both MIDI ports still connected', async () => {
  vi.useFakeTimers()
  const { link, data, commands, uploads, expireTransfer } = simulatedUnit(false, true, 'same ports')
  await link.connect()
  const sync = link.installModules(target.name, [{ module: chordArp.id, data }])
  await vi.advanceTimersByTimeAsync(2100)
  await sync

  expect(statusPage(link)).toContain('The running modules haven’t been saved')
  expect(commands.slice(-5)).toEqual([IDENT, LOAD, SET, MODS, IDENT])
  expect(link.lastConfirmedSet()?.map(mod => mod.id)).toEqual([trackNames.module])
  expect(uploads.filter(action => action === UploadCommand.rollback)).toHaveLength(1)
  const sent = [...uploads]
  expireTransfer()
  await link.retry()
  expect(statusPage(link)).toContain('Previous set restored')
  expect(link.lastConfirmedSet()).toBeUndefined()
  expect(uploads).toEqual(sent)
})

it('recovers the second change against the generation saved by the first change in a batch', async () => {
  vi.useFakeTimers()
  const { link, first, data, uploads, attach, expireTransfer } = simulatedUnit(false, false, 'batch')
  await link.connect()
  expect(link.kept()).toEqual([])
  const sync = link.installModules(target.name, [{ module: trackNames.id, data: first }, { module: chordArp.id, data }])
  await vi.advanceTimersByTimeAsync(2100)
  await sync
  expect(uploads.filter(action => action === UploadCommand.accept)).toHaveLength(1)
  expect(statusPage(link)).toContain('Save unconfirmed')

  expect(uploads.filter(action => action === UploadCommand.rollback)).toHaveLength(1)
  const sent = [...uploads]
  attach()
  await link.retry()
  expect(link.getState().dt2Recovery).toBe('unsaved')
  expect(link.kept()?.every(mod => !mod.sha)).toBe(true)
  expect(link.lastConfirmedSet()?.map(mod => mod.id)).toEqual([trackNames.module])
  expireTransfer()
  await link.retry()
  expect(statusPage(link)).toContain('Previous set restored')
  expect(link.kept()?.map(mod => mod.id)).toEqual([trackNames.module])
  expect(uploads).toEqual(sent)
})

it('preserves the missing recovery acknowledgement when the first read already sees the saved set', async () => {
  vi.useFakeTimers()
  const { link, data, uploads } = simulatedUnit(true, true, 'same ports')
  await link.connect()
  const sync = link.installModules(target.name, [{ module: chordArp.id, data }])
  await vi.advanceTimersByTimeAsync(2100)
  await sync

  expect(link.getState()).toMatchObject({ dt2Recovery: 'restored', notice: { tone: 'error' } })
  expect(link.getState().notice?.text).toContain('recovery')
  expect(link.kept()?.map(mod => mod.id)).toEqual([trackNames.module])
  expect(uploads.filter(action => action === UploadCommand.rollback)).toHaveLength(1)
})
