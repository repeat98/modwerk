import { dot, escape, FOOTER_LINK, heading, kicker, LINK, MAIL, shell, TEXT } from './email-layout'
import { SUPPORT_EMAIL } from '../src/support'
import { notificationLines } from '../src/community/notification-text'
import type { NotificationItem } from '../src/community/notification-contract'
import type { ReleaseNotes } from '../src/community/module-release-notes'

type ActivityEmailItem = NotificationItem & { releaseNotes?: ReleaseNotes }
const KIND_LABELS: Record<string, string> = { reply: 'Reply', mention: 'Mention', post_like: 'Like', module_like: 'Like', message: 'Message', bug_report: 'Bug report',
  module_comment: 'Comment', request_status: 'Feature request', module_update: 'Update', module_rating: 'Rating', announcement: 'News' }
const kindLabel = (kind: string) => KIND_LABELS[kind] ?? (kind.startsWith('issue_') ? 'Report' : 'Activity')

/** The shared scriptless, image-free shell (email-layout.ts). User content is escaped and never linked directly. */
export function renderActivityEmail(items: ActivityEmailItem[], urls: { app: string; notifications: string; settings: string; unsubscribe: string }, more = 0) {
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
    return `<tr><td style="padding:${index ? '18px' : '4px'} 0 18px;${index ? `border-top:1px solid ${MAIL.line};` : ''}">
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
