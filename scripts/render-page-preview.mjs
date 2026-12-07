// Re-export a page's link-preview card from its editable vector source (docs/social-preview/<page>.svg):
//   node scripts/render-page-preview.mjs home|submit|support|projects|forum
//   node scripts/render-page-preview.mjs machine <path> <name>      e.g. digitakt "Digitakt"
// The cards are set in Host Grotesk. Chrome draws them with the site's own font file, so no font
// needs installing: set CHROME to its binary when it is not in the usual macOS place.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const PAGES = { home: 'modwerk-social-preview-v3.jpg', projects: 'projects-social-preview-v3.jpg', submit: 'submit-social-preview-v3.jpg', support: 'support-social-preview-v2.jpg', forum: 'forum-social-preview-v1.jpg', machine: '' }
const [page, path, name] = process.argv.slice(2)
if (page === 'machine') {
  if (!/^[a-z0-9-]+$/.test(path ?? '') || !name) throw new Error('A machine card needs its path and name.')
  PAGES.machine = path + '-social-preview-v1.jpg'
}
if (!PAGES[page]) throw new Error(`Name a page: ${Object.keys(PAGES).join(', ')}.`)
const file = relative => fileURLToPath(new URL(relative, import.meta.url))
const escape = value => value.replace(/[&<>]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character])
const mark = readFileSync(file('../public/modwerk-mark.svg'), 'utf8').replace(/<svg\b[^>]*>/, '<svg width="66" height="66" viewBox="1 1 58 58">')
const svg = readFileSync(file(`../docs/social-preview/${page}.svg`), 'utf8').replace('<!-- MODWERK_MARK -->', mark)
  .replace('{{NAME}}', escape(name ?? '')).replace('{{URL}}', 'modwerk.app/' + path)
const folder = mkdtempSync(join(tmpdir(), 'modwerk-card-')), html = join(folder, 'card.html'), shot = join(folder, 'card.png')
writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:"Host Grotesk";src:url("file://${file('../public/fonts/host-grotesk-latin.woff2')}") format("woff2");font-weight:300 800}html,body{margin:0;overflow:hidden}svg{display:block}</style>${svg}`)
execFileSync(process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1200,630', '--virtual-time-budget=3000', '--allow-file-access-from-files', '--screenshot=' + shot, 'file://' + html], { stdio: 'ignore' })
const target = file(`../public/${PAGES[page]}`)
const image = await sharp(shot).resize(1200, 630).jpeg({ quality: 90, progressive: true, chromaSubsampling: '4:4:4' }).toBuffer()
writeFileSync(target, image)
console.log(`Exported ${target}: ${image.length} bytes, SHA-256 ${createHash('sha256').update(image).digest('hex')}`)
