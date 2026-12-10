-- Private links to the Stability view (server/stability-shares.ts, docs/STATISTICS.md "Share links"): an administrator
-- makes one for a named recipient, such as an instrument's maker or a device maintainer, who then sees the same anonymous
-- figures as #admin/stability without an account. Only the SHA-256 of each link's secret is stored; the secret itself is
-- shown once, when the link is made. The hourly diagnostics cleanup deletes a row 30 days after it expired or was
-- withdrawn.
CREATE TABLE stability_shares (
  id TEXT PRIMARY KEY, -- random, not secret: names the link in the admin list and its withdraw route
  label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 80), -- who the link is for
  token_hash TEXT NOT NULL UNIQUE, -- SHA-256 hex of the secret
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL, -- the administrator account, NULL for the administrator key
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  last_viewed_at TEXT -- updated at most once an hour
);
CREATE INDEX stability_shares_expiry ON stability_shares(expires_at);
