# Ko-fi webhook

The support page (`#support`) shows one card per device maintainer. The owner's card shows the running costs (`SUPPORT_COSTS` in `src/config/support.ts`) and a bar for how much of them tips to the site's Ko-fi covered this month. Every other maintainer's card shows their own Ko-fi and a bar for this month's tips against a goal they set. Ko-fi has no API for reading a goal or a total, so the Worker counts the payments Ko-fi reports to it.

## How it works

- Ko-fi posts each payment to `<community API>/kofi/webhook` as a form field `data` holding JSON with the account's verification token (`server/kofi.ts`). The token tells whose Ko-fi was paid: the site's own (`KOFI_VERIFICATION_TOKEN`) or a device maintainer's (matched by its SHA-256 in `device_support`, `server/device-support.ts`).
- The Worker keeps Ko-fi's message ID (a repeated delivery counts once), the UTC month, the amount in cents, the currency, whether it counts and the recipient (`kofi_payments`, migrations 0105 and 0108; `recipient` NULL is the site's Ko-fi). The payer's name, email address, message and links are never stored.
- Donations and subscriptions count; shop orders and commissions do not. A payer at `example.com` is Ko-fi's **Send test** and never counts.
- `GET <community API>/support/coverage` returns `{ month, euros }`: this UTC month's counted payments to the site's Ko-fi in euros, or `euros: null` while the token is not set. The page and the thank-you add `SUPPORT_COSTS.covered` when `SUPPORT_COSTS.month` (`YYYY-MM`) is the current month, for tips from before the webhook was set up.
- `GET <community API>/support/maintainers` returns every other maintainer's Ko-fi link, goal, currency and this month's counted total in that currency (`total: null` until their webhook is connected).

## Device maintainers

`deviceMaintainers` in `sdk/machines/<id>/machine.json` lists each device's maintainers by GitHub login, set by a reviewed PR and `npm run machines:generate`. One person may maintain several devices and then has one card. The field grants no review or merge rights (`maintainers` and `deviceReviewers` do).

A maintainer connects their Ko-fi themselves:

1. Verify the GitHub account from **Your account → Developer account**, then open **Creator settings → Device support**.
2. Enter the Ko-fi page and a monthly goal with its currency. Only tips in that currency count toward the bar.
3. On Ko-fi's webhooks page (`https://ko-fi.com/manage/webhooks`), set the webhook URL shown in the form, copy Ko-fi's verification token into the form, agree to the public total and save. A Ko-fi account has one webhook URL, so this replaces any other webhook there.
4. Press **Send test** on Ko-fi. It is stored but not counted.

**Disconnect webhook** removes the token; a new token from Ko-fi replaces the old one. The owner's devices use the site's Ko-fi and webhook below, not this form.

## Setup for the site's Ko-fi (owner)

1. On Ko-fi, open the webhooks page and set the webhook URL to `https://octamod-community.octamod.workers.dev/api/kofi/webhook`.
2. Copy the verification token shown there and store it as a Worker secret: `npx wrangler secret put KOFI_VERIFICATION_TOKEN --config wrangler.worker.jsonc`.
3. Press **Send test** on Ko-fi. The test is stored but not counted; `npx wrangler d1 execute octamod-community --remote --config wrangler.worker.jsonc --command "SELECT month,amount_cents,currency,counted,recipient FROM kofi_payments"` shows it with `counted` 0.
4. Tips received earlier this month: set `month` and `covered` in `SUPPORT_COSTS` once.

Until the secret is set, the owner's card shows the costs without a bar; a payment with an unknown token is refused (401, or 503 while no token is set).
