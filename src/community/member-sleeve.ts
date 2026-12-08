// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { memberHash, SPOTS } from './member-hash.ts'

// Without a picture a member gets a tiny sleeve (docs/MODULE_SLEEVES.md): paper, ink and one category ink, cut paper or
// halftone. Style, ink and turn come from a hash of the username, so the same member always looks the same.
// Shared by the site (ForumIdentity.tsx) and the activity email, which links the same sleeve as a PNG.
const INK = '#1e1c1a', PAPER = '#cfc6b5'

/** The sleeve for hash bits `h`; `grain` seeds the paper-edge wobble. */
function sleeveSvg(h: number, grain: number) {
  const spot = SPOTS[h % 8], turn = `<g transform="rotate(${(h >>> 3 & 3) * 90} 32 32)">`
  const multiply = (shape: string) => `<g style="mix-blend-mode:multiply">${shape}</g>`
  const art = [
    // Cut paper: one big spot-ink shape and one small ink shape on paper.
    `<rect width="64" height="64" fill="${PAPER}"/><g filter="url(#f)">${turn}${multiply([`<circle cx="40" cy="40" r="26" fill="${spot}"/>`, `<path d="M0 64V30Q32 18 64 30V64Z" fill="${spot}"/>`, `<path d="M32 32L64 0V64H0Z" fill="${spot}"/>`, `<rect x="-4" y="26" width="72" height="22" rx="8" fill="${spot}"/>`][h >>> 5 & 3])}${[`<circle cx="22" cy="22" r="9" fill="${INK}"/>`, `<rect x="12" y="14" width="26" height="9" rx="4.5" fill="${INK}"/>`, `<circle cx="20" cy="22" r="5.5" fill="${INK}"/><circle cx="34" cy="16" r="5.5" fill="${INK}"/>`, `<path d="M10 30L30 10L30 30Z" fill="${INK}"/>`][h >>> 7 & 3]}</g></g>`,
    // On ink, like the logo tile: a paper shape and a spot-ink dot; a faint ring keeps the disc on the dark page.
    `<rect width="64" height="64" fill="${INK}"/><g filter="url(#f)">${turn}${[`<circle cx="28" cy="36" r="20" fill="${PAPER}"/>`, `<path d="M0 64V34Q32 22 64 34V64Z" fill="${PAPER}"/>`, `<rect x="10" y="10" width="30" height="44" rx="8" fill="${PAPER}"/>`, `<path d="M8 56L32 8L56 56Z" fill="${PAPER}"/>`][h >>> 5 & 3]}<circle cx="46" cy="20" r="9" fill="${spot}"/></g></g><circle cx="32" cy="32" r="31.2" fill="none" stroke="#ffffff52" stroke-width="2"/>`,
    // Halftone print: a spot-ink field, a 45-degree halftone shade and a paper disc.
    `<rect width="64" height="64" fill="${spot}"/><g filter="url(#f)">${turn}<path d="M0 0H64V30Q32 40 0 30Z" fill="url(#d)"/><circle cx="${h >>> 9 & 1 ? 40 : 22}" cy="42" r="12" fill="${PAPER}"/></g></g>`,
    // Split: paper and spot ink cut at an angle, one ink disc.
    `<rect width="64" height="64" fill="${PAPER}"/><g filter="url(#f)"><g transform="rotate(${[-35, -10, 15, 40, 60, 90, 120, 150][h >>> 3 & 7]} 32 32)">${multiply(`<rect x="-20" y="32" width="104" height="60" fill="${spot}"/>`)}</g><circle cx="${h >>> 6 & 1 ? 24 : 40}" cy="${h >>> 6 & 1 ? 24 : 28}" r="10" fill="${INK}"/></g>`,
  ][h >>> 11 & 3]
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><clipPath id="c"><circle cx="32" cy="32" r="32"/></clipPath><filter id="f" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="${grain}"/><feDisplacementMap in="SourceGraphic" scale="2.2"/></filter><pattern id="d" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="3" cy="3" r="1.7" fill="${INK}"/></pattern></defs><g clip-path="url(#c)">${art}</g></svg>`
}

/** The site's sleeve: a CSS background for the member's username. */
export function sleeveAvatar(seed: string) {
  const h = memberHash(seed)
  return `url("data:image/svg+xml,${encodeURIComponent(sleeveSvg(h, h % 97))}")`
}

// Mail clients show no SVG, so mail links one of the sleeves pre-drawn as PNGs (scripts/render-email-sleeves.mjs). The
// key keeps only the hash bits the member's style draws with (the style's bits 11-12 decide which), so there are 832.
const STYLE_BITS = [0x1ff, 0x7f, 0x21f, 0x7f]
export function sleeveKey(seed: string) {
  const h = memberHash(seed), style = h >>> 11 & 3
  return style << 11 | h & STYLE_BITS[style]
}
/** Every key sleeveKey can give, and the drawing for it: the paper-edge wobble comes from the key, not the full hash. */
export const SLEEVE_KEYS = [...new Set(Array.from({ length: 0x2000 }, (_, h) => (h >>> 11 & 3) << 11 | h & STYLE_BITS[h >>> 11 & 3]))]
export const sleeveKeySvg = (key: number) => sleeveSvg(key, key % 97)
/** Where the PNG for a member's sleeve is served, relative to the site. */
export const sleevePath = (seed: string) => `email/sleeves/${sleeveKey(seed).toString(16).padStart(4, '0')}.png`
