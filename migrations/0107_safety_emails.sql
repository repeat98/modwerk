-- Optional emails when a module in someone's set gets a safety fix (release notes with `safety`), no account needed
-- (server/safety-emails.ts). An address is kept only once its owner confirms it from the mail; unconfirmed requests
-- expire after 7 days, and one click in any of these mails deletes the address with its modules and deliveries.
CREATE TABLE safety_email_requests (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  module_ids TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE safety_email_subscribers (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  confirmed_at INTEGER NOT NULL
);
CREATE TABLE safety_email_modules (
  subscriber_id TEXT NOT NULL,
  module_id TEXT NOT NULL,
  PRIMARY KEY(subscriber_id, module_id)
);
CREATE INDEX safety_email_modules_module ON safety_email_modules(module_id);
CREATE TABLE safety_email_deliveries (
  subscriber_id TEXT NOT NULL,
  module_id TEXT NOT NULL,
  version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','sent','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  attempted_at INTEGER,
  PRIMARY KEY(subscriber_id, module_id, version)
);
-- These emails are counted beside the other mail, as totals per day only.
CREATE TABLE account_mail_daily_v7 (
 day TEXT NOT NULL, purpose TEXT NOT NULL CHECK(purpose IN ('verify','reset','activity','welcome','news','beta','diagnostics','safety')),
 accepted INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0, limited INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(day,purpose)
);
INSERT INTO account_mail_daily_v7 SELECT day,purpose,accepted,failed,limited FROM account_mail_daily;
DROP TABLE account_mail_daily;
ALTER TABLE account_mail_daily_v7 RENAME TO account_mail_daily;
