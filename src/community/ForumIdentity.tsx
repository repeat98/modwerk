import type { CSSProperties } from 'react'
import { FORUM_CATEGORIES, type ForumCategory } from './forum-contract'
import { DEVICES_BY_ID } from '../devices/registry'
import { apiUrl, assetUrl } from '../hosting'
import { profileHref } from '../routing'
import { CONTRIBUTION_LABELS, ROLE_LABELS, type ContributionRoles, type MemberRole } from './member-standing'

// With `href` the badge links to the topic, the natural next step after reading a thread.
export function ForumCategoryBadge({ category, href }: { category: ForumCategory; href?: string }) {
  const content = <><span aria-hidden="true" />{FORUM_CATEGORIES[category]}</>
  return href ? <a className="forum-category-badge" data-category={category} href={href}>{content}</a> : <span className="forum-category-badge" data-category={category}>{content}</span>
}

export function ForumMachineBadge({ machine }: { machine: string | null }) {
  const device = machine ? DEVICES_BY_ID[machine] : undefined
  return device ? <a className="forum-machine-badge" href={'#forum?machine=' + device.id}>{device.name}</a> : null
}

// Showcase covers without an image keep the soft two-colour orb colours, seeded by the post.
function memberHash(seed: string) {
  let hash = 2166136261
  for (const character of seed) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619)
  // Mix the bits once more: plain FNV gives short, similar names the same low bits, and so the same colours.
  hash = Math.imul(hash ^ hash >>> 16, 0x85ebca6b); hash = Math.imul(hash ^ hash >>> 13, 0xc2b2ae35); return (hash ^ hash >>> 16) >>> 0
}

export function orbStyle(seed: string) {
  const hash = memberHash(seed)
  // The hues sit in wheel order, so index + 3..5 is always a far-away second colour.
  const first = hash % 8, second = (first + 3 + (hash >>> 3) % 3) % 8
  return { '--orb-a': `var(--orb-${first})`, '--orb-b': `var(--orb-${second})` } as CSSProperties
}

// Without a picture a member gets a tiny sleeve (docs/MODULE_SLEEVES.md): paper, ink and one category ink, cut paper or
// halftone. Style, ink and turn come from a hash of the username, so the same member always looks the same.
const INK = '#1e1c1a', PAPER = '#cfc6b5'
const SPOTS = ['#e0543a', '#e3a428', '#7d8f2c', '#138a7a', '#2f8fcf', '#3a52c4', '#7d58b0', '#dc5a8a']
export function sleeveAvatar(seed: string) {
  const h = memberHash(seed), spot = SPOTS[h % 8], turn = `<g transform="rotate(${(h >>> 3 & 3) * 90} 32 32)">`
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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><clipPath id="c"><circle cx="32" cy="32" r="32"/></clipPath><filter id="f" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="${h % 97}"/><feDisplacementMap in="SourceGraphic" scale="2.2"/></filter><pattern id="d" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="3" cy="3" r="1.7" fill="${INK}"/></pattern></defs><g clip-path="url(#c)">${art}</g></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

// A member's picture when they set one, otherwise their sleeve.
export function ForumAvatar({ username, official, avatar }: { username: string | null; official?: unknown; avatar?: string | null }) {
  const tone = official ? 'official' : username ? [...username].reduce((sum, character) => sum + character.charCodeAt(0), 0) % 5 : 'neutral'
  const picture = !official && !!username && !!avatar
  return <span className="forum-avatar" data-tone={tone} data-picture={picture || undefined} style={!official && !picture && username ? { backgroundImage: sleeveAvatar(username) } : undefined} aria-hidden="true">{official ? <img src={assetUrl('modwerk-mark.svg')} alt="" /> : picture ? <img src={apiUrl('/forum/avatars/' + avatar)} alt="" loading="lazy" decoding="async" /> : null}</span>
}

// Official module threads have no public member profile.
export function ForumAuthorName({ username, official, missing = 'Deleted member' }: { username: string | null; official?: unknown; missing?: string }) {
  return official ? <strong>Modwerk</strong> : username ? <a href={profileHref(username)}>@{username}</a> : <span>{missing}</span>
}

// Only a claim confirmed on both sides earns this: the reviewed catalog names the GitHub handle and the member verified it.
export function ForumMaintainerBadge() {
  return <span className="forum-author-badge forum-maintainer-badge" title="Linked maintainer, confirmed through the module catalog and a GitHub sign-in">Module maintainer</span>
}

// Member roles and the independent beta tester class carry their own badges.
export function ForumRoleBadge({ role, betaTester, contributions }: { role?: MemberRole | null; betaTester?: boolean; contributions?: ContributionRoles }) {
  const showSiteRole = role && role !== 'user' && !(role === 'developer' && contributions?.roles.includes('modder'))
  return <>
    {contributions?.roles.map(kind => <span key={kind} className="forum-role-badge" data-role={kind}>
      {CONTRIBUTION_LABELS[kind]}{kind === 'device-reviewer' && ' · ' + contributions.reviewDevices.map(id => DEVICES_BY_ID[id]?.name ?? id).join(', ')}
    </span>)}
    {showSiteRole && <span className="forum-role-badge" data-role={role}>{ROLE_LABELS[role]}</span>}
    {betaTester && <span className="forum-role-badge" data-role="beta-tester">Beta tester</span>}
  </>
}
