/** The one shell every Modwerk email uses: the site's dark greys, cream links and buttons, the red mark only as small dots.
 * Tables, inline styles and bgcolor attributes only, so Gmail, Apple Mail and Outlook render it alike. No scripts, web
 * fonts or tracking, and no images in the shell: the logo is drawn with table cells. */
export const escape = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)

/** Values from the site's tokens in src/styles.css. */
export const MAIL = { page: '#1a1a1a', card: '#232323', panel: '#2d2d2d', line: '#333333', control: '#474747', heading: '#f4f4f4', body: '#dbdbdb', muted: '#b1b1b1', quiet: '#8f8f8f', accent: '#e9e3d6', ink: '#1e1c1a', brand: '#e0543a' }
export const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"
export const TEXT = `color:${MAIL.body};font-size:15px;line-height:25px;`
export const LINK = `color:${MAIL.accent};text-decoration:underline;`
export const FOOTER_LINK = `color:${MAIL.muted};text-decoration:underline;`
export const STRONG = `color:${MAIL.heading};`
export const PANEL_BG = MAIL.panel
export const BUTTON_BG = MAIL.accent

export const paragraph = (html: string, bottom = '18px') => `<p style="margin:0 0 ${bottom};${TEXT}">${html}</p>`
export const heading = (html: string) => `<h1 style="margin:0 0 20px;color:${MAIL.heading};font-size:26px;line-height:32px;font-weight:bold;letter-spacing:-0.5px;">${html}</h1>`
/** A plain grey line above the heading; `live` puts the small red dot in front of it. */
export const kicker = (text: string, live = false) => `<p style="margin:0 0 10px;color:${MAIL.muted};font-size:13px;line-height:20px;">${live ? dot() : ''}${escape(text)}</p>`
export const dot = () => `<span style="color:${MAIL.brand};font-size:10px;line-height:10px;">&#9679;</span>&nbsp;&nbsp;`
export const signature = (closing: string, top = '10px') => `<p style="margin:${top} 0 0;${TEXT}color:${MAIL.heading};">${closing}<br><strong>Jannik</strong></p>`

/** Cream for the one main action, plain grey for a second. `label` is HTML; `href` is escaped here. */
export function button(href: string, label: string, primary = true, margin = '6px 0 24px') {
  const fill = primary ? MAIL.accent : MAIL.panel, edge = primary ? MAIL.accent : MAIL.control, ink = primary ? MAIL.ink : MAIL.heading
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:${margin};"><tr><td bgcolor="${fill}" style="border-radius:8px;"><a href="${escape(href)}" style="display:inline-block;padding:13px 20px;border:1px solid ${edge};border-radius:8px;color:${ink};font-family:${FONT};font-size:15px;font-weight:bold;line-height:20px;text-decoration:none;">${label}</a></td></tr></table>`
}

const tile = (color: string) => `<td width="5" height="5" style="width:5px;height:5px;background-color:${color};font-size:0;line-height:0;border-radius:1px;">&nbsp;</td>`
/** The app icon: eight cream tiles and the red "mod" tile on an ink square, beside the name. */
const LOGO = `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="30" height="30" align="center" valign="middle" bgcolor="${MAIL.ink}" style="width:30px;height:30px;border:1px solid ${MAIL.line};border-radius:7px;"><table role="presentation" cellpadding="0" cellspacing="2" border="0">${[0, 1, 2].map(row => `<tr>${[0, 1, 2].map(column => tile(row === 2 && column === 2 ? MAIL.brand : MAIL.accent)).join('')}</tr>`).join('')}</table></td>
<td style="padding-left:10px;color:${MAIL.heading};font-size:19px;line-height:24px;font-weight:bold;letter-spacing:-0.3px;">Modwerk</td>
</tr></table>`

/** The whole document: logo, one card holding `body`, then the quiet `footer` paragraphs. */
export function shell({ title, preheader, body, footer }: { title: string; preheader?: string; body: string; footer: string[] }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${title}</title></head>
<body style="margin:0;padding:0;background-color:${MAIL.page};color:${MAIL.body};font-family:${FONT};">
${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${preheader}</div>\n` : ''}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${MAIL.page}"><tr><td align="center" style="padding:32px 16px;font-family:${FONT};">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td style="padding:0 4px 20px;">${LOGO}</td></tr>
<tr><td bgcolor="${MAIL.card}" style="padding:32px 28px;border:1px solid ${MAIL.line};border-radius:10px;">
${body}
</td></tr>
<tr><td style="padding:22px 4px 8px;color:${MAIL.quiet};font-size:12px;line-height:20px;">
${footer.map((line, index) => `<p style="margin:${index === footer.length - 1 ? '0' : '0 0 8px'};">${line}</p>`).join('\n')}
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`
}
