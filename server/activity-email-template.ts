import { EMAIL_HEADER } from './email-style'
import { escape } from './account-email-template'
import { SUPPORT_EMAIL } from '../src/support'
import { notificationLines } from '../src/community/notification-text'
import type { NotificationItem } from '../src/community/notification-contract'
import type { ReleaseNotes } from '../src/community/module-release-notes'

type ActivityEmailItem = NotificationItem & { releaseNotes?: ReleaseNotes }

/** Same scriptless, image-free shell as the account emails. User content is escaped and never linked directly. */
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
  const rows = lines.map(line => {
    const notes = notesById.get(line.ids[0])
    // A red dot marks each new item, as the unread dots do on the site; excerpts read as quotes under their line.
    return `<tr><td width="18" valign="top" style="width:18px;padding:16px 0 0;border-top:1px solid #333333;color:#e0543a;font-size:10px;line-height:23px;">●</td><td style="padding:16px 0;border-top:1px solid #333333;">
<a href="${escape(line.href)}" style="color:#f4f4f4;font-size:15px;line-height:23px;font-weight:bold;text-decoration:none;">${escape(line.text)}</a>
${notes ? `<p style="margin:8px 0 0;color:#c0c0c0;font-size:12px;line-height:20px;font-weight:bold;">Changelog</p>
<ul style="margin:4px 0 0;padding-left:20px;color:#dbdbdb;font-size:14px;line-height:22px;">${notes.changes.map(change => `<li>${escape(change)}</li>`).join('')}</ul>` : line.excerpt ? `<p style="margin:8px 0 0;padding:0 0 0 12px;border-left:2px solid #474747;color:#c0c0c0;font-size:14px;line-height:22px;">${escape(line.excerpt)}</p>` : ''}
</td></tr>`
  }).join('\n')
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:0;background-color:#1a1a1a;color:#f4f4f4;font-family:Arial,Helvetica,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escape(lines[0]?.text ?? subject)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#1a1a1a"><tr><td align="center" style="padding:32px 16px;">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
${EMAIL_HEADER}
<tr><td bgcolor="#232323" style="padding:28px 28px 20px;border:1px solid #333333;border-radius:12px;">
<p style="margin:0 0 14px;color:#c0c0c0;font-size:13px;line-height:20px;font-weight:bold;"><span style="color:#e0543a;">●</span>&nbsp; Community activity</p>
<h1 style="margin:0 0 18px;color:#f4f4f4;font-size:24px;line-height:32px;font-weight:bold;letter-spacing:-0.5px;">What's new on Modwerk</h1>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${rows}
</table>
${more ? `<p style="margin:14px 0 0;color:#dbdbdb;font-size:14px;line-height:22px;">…and ${more} more in your notifications.</p>` : ''}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 4px;"><tr><td bgcolor="#e9e3d6" style="border-radius:7px;text-align:center;">
<a href="${escape(urls.notifications)}" style="display:inline-block;padding:13px 20px;border:1px solid #e9e3d6;border-radius:7px;color:#1e1c1a;font-size:14px;font-weight:bold;line-height:20px;text-decoration:none;">Open your notifications</a>
</td></tr></table>
</td></tr>
<tr><td style="padding:24px 8px 8px;color:#a6a6a6;font-size:12px;line-height:21px;">
<p style="margin:0 0 8px;">${footer} <a href="${escape(urls.settings)}" style="color:#c0c0c0;text-decoration:underline;">Choose what you receive</a> · <a href="${escape(urls.unsubscribe)}" style="color:#c0c0c0;text-decoration:underline;">Unsubscribe</a></p>
<p style="margin:0;">Need help? <a href="mailto:${escape(SUPPORT_EMAIL)}" style="color:#c0c0c0;text-decoration:underline;">Contact support</a></p>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`
  return { subject, text, html }
}
