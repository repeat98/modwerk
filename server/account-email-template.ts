import { SUPPORT_EMAIL } from '../src/support'
import { button, escape, FOOTER_LINK, heading, kicker, LINK, MAIL, paragraph, shell } from './email-layout'
export { escape }

const BRAND = 'Modwerk'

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
  const html = shell({
    title: `${action} · ${BRAND}`,
    preheader: `${action} for Modwerk. Your one-use link expires in ${expiry}.`,
    body: `${kicker('Your Modwerk account')}
${heading(action)}
${paragraph(explanation, '24px')}
${button(parsed.href, action, true, '0')}
<p style="margin:16px 0 26px;color:${MAIL.muted};font-size:13px;line-height:20px;">This link works once and expires in ${expiry}.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid ${MAIL.line};padding-top:20px;">
<p style="margin:0 0 10px;color:${MAIL.muted};font-size:13px;line-height:22px;">If you did not request this, ignore this message. Your account will stay unchanged.</p>
<p style="margin:0;color:${MAIL.muted};font-size:13px;line-height:22px;">Button not working? <a href="${href}" style="${LINK}">Open the ${purpose === 'verify' ? 'verification' : 'password reset'} link</a>.</p>
</td></tr></table>`,
    footer: ['Modwerk will never ask you to send firmware, passwords or recovery links.', `Need help? <a href="mailto:${escape(SUPPORT_EMAIL)}" style="${FOOTER_LINK}">Contact support</a>`],
  })
  return { subject: action + ' · ' + BRAND, text, html }
}
