/** The site's look in mail (src/styles.css): grey panels, cream for links and buttons, one red mark. Tables and inline styles only. */

const tile = (color: string) => `<td width="7" height="7" bgcolor="${color}" style="width:7px;height:7px;border-radius:2px;font-size:0;line-height:0;">&nbsp;</td>`
const gap = '<td width="2" style="width:2px;font-size:0;line-height:0;">&nbsp;</td>'
const tileRow = (colors: string[]) => `<tr>${colors.map(tile).join(gap)}</tr>`
/** The logo drawn in table cells: eight paper tiles and the red mod tile, so it shows without loading a picture. */
const MARK = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">${[
  ['#e9e3d6', '#e9e3d6', '#e9e3d6'], ['#e9e3d6', '#e9e3d6', '#e9e3d6'], ['#e9e3d6', '#e9e3d6', '#e0543a'],
].map(tileRow).join('<tr><td height="2" colspan="5" style="height:2px;font-size:0;line-height:0;">&nbsp;</td></tr>')}</table>`
export const EMAIL_HEADER = `<tr><td style="padding:0 8px 22px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle" style="padding:0 11px 0 0;">${MARK}</td><td valign="middle" style="font-size:24px;line-height:28px;font-weight:bold;letter-spacing:-0.5px;color:#f4f4f4;">Modwerk</td></tr></table></td></tr>`

const OLD_HEADER = /<tr><td style="padding:0 8px 24px;font-size:26px;font-weight:bold;letter-spacing:-1px;color:#ffffff;">Modwerk<span style="color:#c7a16c;"> ▪<\/span><\/td><\/tr>\s*<tr><td bgcolor="#c7a16c" height="3" style="height:3px;line-height:3px;font-size:0;">&nbsp;<\/td><\/tr>/g
const OLD_EYEBROW = /<p style="margin:0 0 16px;color:#c7a16c;font-size:11px;line-height:18px;font-weight:bold;letter-spacing:1.8px;text-transform:uppercase;">/g
const EYEBROW = '<p style="margin:0 0 14px;color:#c0c0c0;font-size:13px;line-height:20px;font-weight:bold;"><span style="color:#e0543a;">●</span>&nbsp; '
const PALETTE: [string, string][] = [
  ['#171719', '#1a1a1a'], ['#232327', '#232323'], ['#1c1c1f', '#1a1a1a'], ['#303036', '#2d2d2d'],
  ['#36363e', '#333333'], ['#41414a', '#333333'], ['#555561', '#474747'],
  ['#f4f4f8', '#f4f4f4'], ['#ededf2', '#f4f4f4'], ['#c4c4ce', '#dbdbdb'], ['#a8a8b8', '#c0c0c0'], ['#90909e', '#a6a6a6'],
  ['#c4c9ff', '#e9e3d6'], ['#b9bdd7', '#c0c0c0'],
]

/** Turns a mail written in the first look (apricot bar, blue buttons) into the current one. */
export function restyleEmail(html: string) {
  let out = html.replace(OLD_HEADER, EMAIL_HEADER).replace(OLD_EYEBROW, EYEBROW)
    .replaceAll('border-top:0;border-radius:0 0 12px 12px;', 'border-radius:12px;')
    // Primary buttons: cream with dark ink, as on the site. Secondary buttons keep white text on grey.
    .replace(/(bgcolor=")#(?:727dde|5f6ac7)(")/g, '$1#e9e3d6$2')
    .replace(/border:1px solid #(?:727dde|5f6ac7);(border-radius:7px;)color:#ffffff;/g, 'border:1px solid #e9e3d6;$1color:#1e1c1a;')
    // What is left of the apricot: the changelog label, quote rules and feature marks.
    .replace(/(<p style="margin:8px 0 0;)color:#c7a16c;/g, '$1color:#c0c0c0;')
    .replaceAll('border-left:3px solid #c7a16c;', 'border-left:3px solid #474747;')
    .replaceAll('color:#c7a16c;', 'color:#e0543a;')
  for (const [from, to] of PALETTE) out = out.replaceAll(from, to)
  return out
}
