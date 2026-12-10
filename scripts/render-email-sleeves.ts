// Draws public/email/sleeves/<key>.png, the sleeve avatars (src/community/member-sleeve.ts) the activity email shows for
// members without a picture: mail clients show no SVG. 64 pixels for a 32-pixel disc. Run under Node 24 when the sleeve
// art changes:  node scripts/render-email-sleeves.ts   (src/community/member-sleeve.test.ts checks they are current)
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { SLEEVE_KEYS, sleeveKeySvg } from '../src/community/member-sleeve.ts'

const dir = fileURLToPath(new URL('../public/email/sleeves/', import.meta.url))
const name = (key: number) => key.toString(16).padStart(4, '0') + '.png'
// Rasterise at 4x, then downsample, so the disc edge stays even; a palette keeps each file near 1 KB.
const render = (key: number) => sharp(Buffer.from(sleeveKeySvg(key)), { density: 72 * 4 }).resize(64, 64).png({ palette: true, quality: 90, effort: 10 }).toBuffer()

rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
let bytes = 0
for (const key of SLEEVE_KEYS) { const png = await render(key); bytes += png.length; writeFileSync(path.join(dir, name(key)), png) }
console.log(`${SLEEVE_KEYS.length} sleeves, ${Math.round(bytes / 1024)} KB in public/email/sleeves`)
