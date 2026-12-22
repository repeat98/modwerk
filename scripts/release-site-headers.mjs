// SPDX-License-Identifier: GPL-3.0-or-later
// Browser fragments including #account all load the root document.
for (const path of ['/', '/#account', '/library/', '/digitakt-ii/', '/faq/']) {
  const page = await fetch('https://modwerk.app' + path, { redirect: 'error', signal: AbortSignal.timeout(15000) })
  await page.body?.cancel()
  if (!page.ok || !page.headers.get('Content-Type')?.includes('text/html') ||
      !/(?:^|[,;])\s*frame-ancestors\s+'none'\s*(?:$|[,;])/i.test(page.headers.get('Content-Security-Policy') ?? '') ||
      page.headers.get('X-Frame-Options')?.toUpperCase() !== 'DENY')
    throw new Error('Missing framing protection for ' + path + ' (HTTP ' + page.status + ')')
}
const session = await fetch('https://modwerk.app/api/auth/session', { redirect:'error', signal:AbortSignal.timeout(15000) })
if (!session.ok || !(await session.json()).available || session.headers.has('X-Octamod-Session'))
  throw new Error('The site API is unavailable or returned a session credential.')
