import { readdirSync, readFileSync } from 'node:fs'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { SLEEVE_KEYS, sleeveAvatar, sleeveKey, sleeveKeySvg, sleevePath } from './member-sleeve'

const dir = new URL('../../public/email/sleeves/', import.meta.url)
const site = (name: string) => decodeURIComponent(sleeveAvatar(name).slice('url("data:image/svg+xml,'.length, -2))
const withoutGrain = (svg: string) => svg.replace(/ seed="\d+"/, '')

describe('mail sleeves', () => {
  it('draws the key exactly as the site draws the member, but for the paper-edge wobble', () => {
    for (let index = 0; index < 3000; index++) {
      const name = 'member' + index
      expect(withoutGrain(sleeveKeySvg(sleeveKey(name)))).toBe(withoutGrain(site(name)))
    }
    // Every hash in the low 13 bits lands on a listed key, so no member links a missing file.
    const keys = new Set(SLEEVE_KEYS)
    expect(Array.from({ length: 3000 }, (_, index) => sleeveKey('m' + index)).every(key => keys.has(key))).toBe(true)
  })

  it('has one pre-drawn PNG for every key and nothing else, and they match the current art', async () => {
    const files = readdirSync(dir).sort()
    expect(files).toEqual(SLEEVE_KEYS.map(key => key.toString(16).padStart(4, '0') + '.png').sort())
    expect(sleevePath('izs_serg')).toMatch(/^email\/sleeves\/[0-9a-f]{4}\.png$/)
    // A spot check: after an art change, run node scripts/render-email-sleeves.ts.
    for (const key of SLEEVE_KEYS.filter((_, index) => index % 101 === 0)) {
      const pixels = (input: Buffer) => sharp(input, { density: 72 * 4 }).resize(64, 64).flatten({ background: '#000000' }).raw().toBuffer()
      const [fresh, stored] = await Promise.all([pixels(Buffer.from(sleeveKeySvg(key))), pixels(readFileSync(new URL(key.toString(16).padStart(4, '0') + '.png', dir)))])
      let off = 0
      for (let at = 0; at < fresh.length; at++) off += Math.abs(fresh[at] - stored[at])
      expect(off / fresh.length, 'sleeve ' + key.toString(16)).toBeLessThan(1.5)
    }
  })
})
