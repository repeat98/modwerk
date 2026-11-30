// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
export const SUPPORT_URL = 'https://ko-fi.com/jannikassfalg'
/** The site owner's GitHub login. Their device cards use SUPPORT_URL, the site's webhook and SUPPORT_COSTS as the goal. */
export const SUPPORT_OWNER = 'repeat98'
/** The support page's description and link preview (docs/SOCIAL-PREVIEW.md); bump the image's version when the artwork changes. */
export const SUPPORT_DESCRIPTION = 'Modwerk is free to use. Help out on Discord and in the forum, or tip the site and the maintainer of your instrument on Ko-fi.'
export const SUPPORT_PREVIEW_IMAGE = 'support-social-preview-v1.jpg'
export const SUPPORT_PREVIEW_ALT = 'Support Modwerk: tip the site or a device’s maintainer. Four drawings: a cup with a heart for tips, servers for hosting, a person at an instrument for maintainers, and a speech bubble, a bug and code for helping out.'

/** Running costs shown in the support dialogs, whole euros, updated by hand: `monthly` for hosting and the tokens
 * Modwerk is built with (0 hides them), optionally split into `hosting` and `tokens`. The Ko-fi bar reads the month's tips
 * from the webhook (server/kofi.ts); `month` ('YYYY-MM') and `covered` add tips it did not see, such as ones from before
 * it was set up, and alone show a bar while the webhook is not connected. */
export type SupportCosts = { monthly: number; hosting?: number; tokens?: number; month?: string; covered?: number }
export const SUPPORT_COSTS: SupportCosts = { monthly: 145 }
