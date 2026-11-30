-- Device maintainers' Ko-fi support (server/device-support.ts): one row per person, whatever number of devices their
-- machine.json `deviceMaintainer` names them for. The Ko-fi verification token is kept only as its SHA-256, enough to tell
-- whose Ko-fi a webhook delivery came from. The goal is whole units of `currency` a month.
CREATE TABLE device_support (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  github_login TEXT NOT NULL,
  ko_fi_url TEXT NOT NULL DEFAULT '',
  goal INTEGER,
  currency TEXT NOT NULL DEFAULT 'EUR',
  token_hash TEXT UNIQUE,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX device_support_login ON device_support(lower(github_login));

-- Whose Ko-fi a payment reached: NULL for the site's own Ko-fi (KOFI_VERIFICATION_TOKEN), else a device maintainer's user id.
ALTER TABLE kofi_payments ADD COLUMN recipient TEXT;
CREATE INDEX kofi_payments_recipient_month ON kofi_payments(recipient, month, counted);
