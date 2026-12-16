import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import sharp from 'sharp'

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}

/** Title lines for a card: words kept whole, at most `lines` lines of about `width` characters, the last one ending in an ellipsis when the title is longer. */
export function wrapTitle(title: string, width = 26, lines = 3): string[] {
  const out: string[] = []
  let line = ''
  const words = title.split(/\s+/).filter(Boolean).flatMap(word => word.length > width ? word.match(new RegExp(`.{1,${width}}`, 'g'))! : [word])
  for (const [index, word] of words.entries()) {
    if (line && (line + ' ' + word).length > width) {
      out.push(line)
      line = ''
      if (out.length === lines) { out[lines - 1] = out[lines - 1].slice(0, width - 1).trimEnd() + '…'; return out }
    }
    line = line ? line + ' ' + word : word
    if (index === words.length - 1) out.push(line)
  }
  return out
}

export type SocialCard = { kicker: string; title: string; left?: string; right?: string }

/** A 1200 × 630 JPEG on the sleeves' paper with the Modwerk mark: a small heading, the title (up to three lines) and an optional line at each bottom corner. */
export async function socialCard(root: string, card: SocialCard): Promise<Buffer> {
  const mark = readFileSync(resolve(root, 'public/modwerk-mark.svg'), 'utf8').replace(/<svg\b[^>]*>/, '<svg x="1052" y="60" width="72" height="72" viewBox="1 1 58 58">')
  const lines = wrapTitle(card.title)
  const size = 76, top = 300 - ((lines.length - 1) * size) / 2
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <rect width="1200" height="630" fill="#e9e3d6"/><rect x="1040" y="48" width="96" height="96" rx="20" fill="#1e1c1a"/>
    ${mark}
    <text x="64" y="96" fill="#a83f2b" font-family="sans-serif" font-weight="600" font-size="30">${escapeHtml(card.kicker)}</text>
    ${lines.map((line, index) => `<text x="64" y="${top + index * size}" fill="#1e1c1a" font-family="sans-serif" font-weight="700" font-size="${size - 12}">${escapeHtml(line)}</text>`).join('')}
    ${card.left ? `<text x="64" y="570" fill="#1e1c1a" font-family="sans-serif" font-weight="600" font-size="28">${escapeHtml(card.left)}</text>` : ''}
    ${card.right ? `<text x="1136" y="570" text-anchor="end" fill="#1e1c1a" font-family="sans-serif" font-size="28">${escapeHtml(card.right)}</text>` : ''}
  </svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer()
}
