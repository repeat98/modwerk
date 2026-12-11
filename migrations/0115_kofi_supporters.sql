-- Public supporters for the support page's wall (server/kofi.ts): only counted tips the supporter left public on Ko-fi,
-- to the site's Ko-fi or a device maintainer's. Ko-fi's transaction ID (so a webhook delivery and a row imported from
-- Ko-fi's export count once), the name shown on Ko-fi, and the UTC month and time of the tip, which order the wall newest
-- first. No amount, email address, message or link is stored, and names are never ranked.
CREATE TABLE kofi_supporters (
  transaction_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  month TEXT NOT NULL,
  tipped_at TEXT NOT NULL
);
CREATE INDEX kofi_supporters_month ON kofi_supporters(month, tipped_at);
