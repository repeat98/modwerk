import { dot, escape, FOOTER_LINK, heading, kicker, LINK, MAIL, OFFICIAL_AVATAR, shell, TEXT } from './email-layout'
import { SUPPORT_EMAIL } from '../src/support'
import { notificationLines } from '../src/community/notification-text'
import type { NotificationItem } from '../src/community/notification-contract'
import type { ReleaseNotes } from '../src/community/module-release-notes'
import { memberHash, SPOTS } from '../src/community/member-hash'

type ActivityEmailItem = NotificationItem & { releaseNotes?: ReleaseNotes }
const KIND_LABELS: Record<string, string> = { reply: 'Reply', mention: 'Mention', post_like: 'Like', module_like: 'Like', message: 'Message', bug_report: 'Bug report',
  module_comment: 'Comment', request_status: 'Feature request', module_update: 'Update', module_rating: 'Rating', module_milestone: 'Milestone', announcement: 'News' }
const kindLabel = (kind: string) => KIND_LABELS[kind] ?? (kind.startsWith('issue_') ? 'Report' : 'Activity')

const disc = (fill: string, ink: string, letter: string) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="32" height="32" align="center" valign="middle" bgcolor="${fill}" style="width:32px;height:32px;border-radius:16px;background-color:${fill};color:${ink};font-size:14px;line-height:32px;font-weight:bold;">${letter}</td></tr></table>`
const picture = (src: string, fill: string) => `<img src="${escape(src)}" width="32" height="32" alt="" style="display:block;width:32px;height:32px;border:0;border-radius:16px;background-color:${fill};">`
/** Modwerk's mark for official items; a member's public picture from the API (the same URL the forum shows); a GitHub
 * actor's own GitHub picture, since the line names them "on GitHub"; else a disc in the member's sleeve ink with their first letter. */
function avatar(line: { actor: string | null; official: boolean; avatar: string | null; github?: string | null }, api?: string) {
  if (line.official) return picture(OFFICIAL_AVATAR, MAIL.ink)
  if (!line.actor) return disc(MAIL.control, MAIL.muted, '?')
  if (api && line.avatar && /^[a-f0-9-]{36}$/.test(line.avatar)) return picture(new URL('forum/avatars/' + line.avatar, api).href, MAIL.control)
  if (line.github && /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(line.github)) return picture(`https://github.com/${line.github}.png?size=64`, MAIL.control)
  const fill = SPOTS[memberHash(line.actor) % 8], [r, g, b] = [1, 3, 5].map(at => parseInt(fill.slice(at, at + 2), 16))
  // Dark ink on the lighter inks, white on the deep blues and violet.
  return disc(fill, 0.299 * r + 0.587 * g + 0.114 * b > 120 ? MAIL.ink : '#ffffff', escape([...line.actor][0].toUpperCase()))
}

/** The shared scriptless shell (email-layout.ts); the only images are members' public pictures, from `urls.api` when given. User content is escaped and never linked directly. */
export function renderActivityEmail(items: ActivityEmailItem[], urls: { app: string; notifications: string; settings: string; unsubscribe: string; api?: string }, more = 0) {
  const app = new URL(urls.app)
  const lines = notificationLines(items, target => new URL(target, app).href)
  const notesById = new Map(items.filter(item => item.kind === 'module_update' && item.releaseNotes?.version === item.module_version).map(item => [item.id, item.releaseNotes!]))
  const total = items.length + more
  const releasesOnly = items.every(item => item.kind === 'module_update')
  const subject = (releasesOnly ? `Your daily Modwerk module updates (${total})` : lines.length === 1 && !more ? lines[0].text : `${total} new ${total === 1 ? 'notification' : 'notifications'} on Modwerk`).replace(/[\r\n]+/g, ' ').slice(0, 150)
  const footer = `You receive activity email because it is on for your Modwerk account.`
  const text = [`What's new on Modwerk`, '', ...lines.flatMap(line => {
    const notes = notesById.get(line.ids[0])
    return [line.text, ...(notes ? ['  Changelog', ...notes.changes.map(change => '  - ' + change)] : line.excerpt ? ['  ' + line.excerpt] : []), '  ' + line.href, '']
  }), ...(more ? [`…and ${more} more in your notifications: ${urls.notifications}`, ''] : []),
    footer, `Choose what you receive: ${urls.settings}`, `Unsubscribe from activity email: ${urls.unsubscribe}`].join('\n')
  const rows = lines.map((line, index) => {
    const notes = notesById.get(line.ids[0])
    // Names stand out the way they do in the bell: every @handle in the line is bold.
    const title = escape(line.text).replace(/@[\w.-]+/g, name => `<strong style="color:#ffffff;">${name}</strong>`)
    return `<tr><td width="44" valign="top" style="width:44px;padding:${index ? '18px' : '4px'} 0 18px;${index ? `border-top:1px solid ${MAIL.line};` : ''}">${avatar(line, urls.api)}</td><td valign="top" style="padding:${index ? '18px' : '4px'} 0 18px;${index ? `border-top:1px solid ${MAIL.line};` : ''}">
<p style="margin:0 0 6px;color:${MAIL.muted};font-size:12px;line-height:18px;">${dot()}${kindLabel(line.kind)}</p>
<a href="${escape(line.href)}" style="color:${MAIL.heading};font-size:16px;line-height:24px;text-decoration:none;">${title}</a>
${notes ? `<p style="margin:10px 0 0;color:${MAIL.muted};font-size:12px;line-height:18px;">Changelog</p>
<ul style="margin:4px 0 0;padding-left:20px;color:${MAIL.body};font-size:14px;line-height:22px;">${notes.changes.map(change => `<li>${escape(change)}</li>`).join('')}</ul>` : line.excerpt ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:10px 0 0;"><tr><td style="padding:1px 0 1px 12px;border-left:2px solid ${MAIL.control};color:${MAIL.muted};font-size:14px;line-height:22px;">${escape(line.excerpt)}</td></tr></table>` : ''}
<p style="margin:10px 0 0;font-size:13px;line-height:20px;"><a href="${escape(line.href)}" style="${LINK}font-weight:bold;">Open</a></p>
</td></tr>`
  }).join('\n')
  const html = shell({
    title: escape(subject),
    preheader: escape(lines[0]?.text ?? subject),
    body: `${kicker(`${total} new`, true)}
${heading('What’s new on Modwerk')}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${rows}
</table>
${more ? `<p style="margin:6px 0 0;padding-top:18px;border-top:1px solid ${MAIL.line};${TEXT}">…and ${more} more. <a href="${escape(urls.notifications)}" style="${LINK}">Open your notifications</a></p>` : ''}`,
    footer: [`${footer} <a href="${escape(urls.settings)}" style="${FOOTER_LINK}">Choose what you receive</a> · <a href="${escape(urls.unsubscribe)}" style="${FOOTER_LINK}">Unsubscribe</a>`,
      `Need help? <a href="mailto:${escape(SUPPORT_EMAIL)}" style="${FOOTER_LINK}">Contact support</a>`],
  })
  return { subject, text, html }
}
