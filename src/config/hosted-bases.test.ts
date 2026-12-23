import { describe, expect, it, vi } from 'vitest'
import { hostedOctatrackEntry, hostedStockEntries } from './hosted-bases'
import { buildLayout, layoutIdentity } from '../engine/elekloader/base-variants'
import { hostedPins } from '../engine/elekloader/hosted-pins'
import { STEP_IDENTITIES } from '../engine/elekloader/base-step'

const image = (identity: string, layout: string, step?: boolean) => ({ machine: 'octatrack', sha256: 'a'.repeat(64), size: 1, ...hostedPins.find(pin => pin.identity === identity), identity, layout, step, file: 'base.bin' })

describe('hosted Octatrack base', () => {
  const layout = buildLayout()
  it('takes the image whose identity the site publishes for the layout it would build', () => {
    const good = image(layoutIdentity(layout)!, layout)
    expect(hostedOctatrackEntry([image('f'.repeat(64), layout), good], undefined)).toBe(good)
  })
  it('requires a pinned digest and size and admits only the reviewed historical container', () => {
    const good = image(layoutIdentity(layout)!, layout)
    expect(hostedOctatrackEntry([{ ...good, sha256: 'a'.repeat(64) }])).toBeUndefined()
    expect(hostedOctatrackEntry([{ ...good, size: good.size + 1 }])).toBeUndefined()
    const old = image(STEP_IDENTITIES.off, 'off', true)
    const historical = { ...old, sha256: old.legacy! }
    expect(hostedOctatrackEntry([historical], 'off', true)).toBe(historical)
    expect(hostedOctatrackEntry([{ ...good, sha256: old.legacy! }])).toBeUndefined()
  })
  it('rejects altered bytes of the approved length for both normal and step downloads', async () => {
    const normal = image(layoutIdentity(layout)!, layout), step = image(STEP_IDENTITIES.off, 'off', true)
    const download = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ images: [normal, step] }))
      .mockResolvedValueOnce(new Response(new Uint8Array(normal.size)))
      .mockResolvedValueOnce(new Response(new Uint8Array(step.size)))
    try {
      const { hostedOctatrackBase } = await import('./hosted-bases')
      await expect(hostedOctatrackBase()).rejects.toThrow('arrived damaged')
      await expect(hostedOctatrackBase('off', true)).rejects.toThrow('arrived damaged')
    } finally { download.mockRestore() }
  })
  it('refuses an unpublished identity and keeps step and main images apart', () => {
    expect(hostedOctatrackEntry([image('f'.repeat(64), layout)])).toBeUndefined()
    const step = image(STEP_IDENTITIES.main, 'main', true)
    expect(hostedOctatrackEntry([step], 'main')).toBeUndefined()
    expect(hostedOctatrackEntry([step], 'main', true)).toBe(step)
    expect(hostedOctatrackEntry([image(STEP_IDENTITIES.off, 'main', true)], 'main', true)).toBeUndefined()
  })
})

describe('hosted stock OS files', () => {
  const releases = [{ version: '1.53', sha256: '1'.repeat(64) }, { version: '1.54', sha256: '2'.repeat(64) }]
  const stock = (machine: string, sha256: string) => ({ machine, identity: sha256, sha256, size: 1, file: 'OS.syx', stock: true })
  it('lists only releases this site builds from, newest first', () => {
    const entries = hostedStockEntries([stock('digitakt', '1'.repeat(64)), stock('digitakt', '2'.repeat(64)), stock('digitakt', '3'.repeat(64))], 'digitakt', releases)
    expect(entries.map(entry => entry.os)).toEqual(['1.54', '1.53'])
  })
  it('ignores another machine, a base image and an entry whose identity is not its hash', () => {
    expect(hostedStockEntries([stock('digitone', '2'.repeat(64)), { ...stock('digitakt', '2'.repeat(64)), stock: false }, { ...stock('digitakt', '2'.repeat(64)), identity: 'f'.repeat(64) }], 'digitakt', releases)).toEqual([])
  })
  it('never offers a stock file as the Octatrack base image', () => {
    const layout = buildLayout()
    expect(hostedOctatrackEntry([{ ...stock('octatrack', layoutIdentity(layout)!), layout }])).toBeUndefined()
  })
})
