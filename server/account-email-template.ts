import { EMAIL_HEADER } from './email-style'
import { SUPPORT_EMAIL } from '../src/support'

const BRAND = 'Modwerk'
export const escape = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)

/** Tables and inline styles work without scripts, remote fonts, images or tracking. */
export function renderAccountEmail(purpose: 'verify' | 'reset', link: string) {
  const parsed = new URL(link)
  if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error('Account links must use HTTP or HTTPS.')
  const action = purpose === 'verify' ? 'Verify your email address' : 'Reset your password'
  const expiry = purpose === 'verify' ? '24 hours' : '30 minutes'
  const explanation = purpose === 'verify'
    ? 'Confirm your email address to finish creating your Modwerk account. You will need the password you chose when registering.'
    : 'Choose a new password for your Modwerk account. Your other sessions will be signed out after the change.'
  const href = escape(parsed.href)
  const text = `${action} for ${BRAND}\n\n${parsed.href}\n\nThis link expires in ${expiry} and works once. ${purpose === 'verify' ? 'You will need the password you chose when registering. ' : ''}If you did not request this, ignore this message.\n\n${BRAND} will never ask you to send firmware.`
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${action} · ${BRAND}</title></head>
<body style="margin:0;padding:0;background-color:#1a1a1a;color:#f4f4f4;font-family:Arial,Helvetica,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${action} for Modwerk. Your one-use link expires in ${expiry}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#1a1a1a"><tr><td align="center" style="padding:32px 16px;">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
${EMAIL_HEADER}
<tr><td bgcolor="#232323" style="padding:32px 28px;border:1px solid #333333;border-radius:12px;">
<p style="margin:0 0 14px;color:#c0c0c0;font-size:13px;line-height:20px;font-weight:bold;"><span style="color:#e0543a;">●</span>&nbsp; Your Modwerk account</p>
<h1 style="margin:0 0 18px;color:#f4f4f4;font-size:28px;line-height:36px;font-weight:bold;letter-spacing:-0.5px;">${action}</h1>
<p style="margin:0 0 26px;color:#dbdbdb;font-size:15px;line-height:25px;">${explanation}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#e9e3d6" style="border-radius:7px;text-align:center;">
<a href="${href}" style="display:inline-block;padding:15px 22px;border:1px solid #e9e3d6;border-radius:7px;color:#1e1c1a;font-size:15px;font-weight:bold;line-height:20px;text-decoration:none;">${action}</a>
</td></tr></table>
<p style="margin:18px 0 26px;color:#c0c0c0;font-size:12px;line-height:20px;">This link works once and expires in ${expiry}.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid #333333;padding-top:22px;">
<p style="margin:0 0 12px;color:#c0c0c0;font-size:13px;line-height:22px;">If you did not request this, ignore this message. Your account will stay unchanged.</p>
<p style="margin:0;color:#c0c0c0;font-size:13px;line-height:22px;">Button not working? <a href="${href}" style="color:#e9e3d6;text-decoration:underline;">Open the ${purpose === 'verify' ? 'verification' : 'password reset'} link</a>.</p>
</td></tr></table>
</td></tr>
<tr><td style="padding:24px 8px 8px;color:#a6a6a6;font-size:12px;line-height:21px;">
<p style="margin:0 0 8px;">Modwerk will never ask you to send firmware, passwords or recovery links.</p>
<p style="margin:0;">Need help? <a href="mailto:${escape(SUPPORT_EMAIL)}" style="color:#c0c0c0;text-decoration:underline;">Contact support</a></p>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`
  return { subject: action + ' · ' + BRAND, text, html }
}
