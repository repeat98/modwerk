-- The admin Stability view (server/stability.ts, docs/STATISTICS.md): the five-minute cron processes each finished UTC
-- hour of shared Octatrack diagnostics once and keeps only what these tables hold. No table holds an account, guest ID,
-- report or module list; the working tables key a sharer by an HMAC digest keyed with a server secret.

-- The hours already processed, oldest first: the cron's cursor. Hourly cleanup keeps 31 days.
CREATE TABLE stability_hours (
  hour TEXT PRIMARY KEY, -- 'YYYY-MM-DDTHH'
  done_at TEXT NOT NULL
) WITHOUT ROWID;

-- Log records already counted, so a log uploaded again at a later connection counts once: the sharer digest, the
-- unit's boot and the record's sequence number, and the UTC day it was counted. Hourly cleanup keeps 31 days.
CREATE TABLE stability_seen (
  sharer TEXT NOT NULL,
  boot INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  day TEXT NOT NULL,
  PRIMARY KEY(sharer,boot,seq)
) WITHOUT ROWID;
CREATE INDEX stability_seen_day ON stability_seen(day);

-- Which published base each unit start ran, from the log's BASE incident (NULL: a development build), so records
-- uploaded later, or under another base, count under their own start's base: the sharer digest, the boot and the
-- UTC day the start was last seen. Hourly cleanup keeps 31 days.
CREATE TABLE stability_boots (
  sharer TEXT NOT NULL,
  boot INTEGER NOT NULL,
  version TEXT,
  day TEXT NOT NULL,
  PRIMARY KEY(sharer,boot)
) WITHOUT ROWID;
CREATE INDEX stability_boots_day ON stability_boots(day);

-- Runs that failed on an hour not yet processed; after three the cron passes over it. Deleted once it is processed.
CREATE TABLE stability_attempts (
  hour TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL
) WITHOUT ROWID;

-- The open day's sums per sharer digest, base version and processed hour; `member` marks a verified member who counts
-- towards the five, `published` the batches the page already shows. Deleted when the day closes.
CREATE TABLE stability_work (
  day TEXT NOT NULL,
  hour TEXT NOT NULL,
  sharer TEXT NOT NULL,
  member INTEGER NOT NULL CHECK(member IN (0,1)),
  version TEXT NOT NULL,
  samples INTEGER NOT NULL DEFAULT 0,
  cpu INTEGER NOT NULL DEFAULT 0,
  dsp INTEGER NOT NULL DEFAULT 0,
  timed INTEGER NOT NULL DEFAULT 0,
  dropouts INTEGER NOT NULL DEFAULT 0,
  freeze INTEGER NOT NULL DEFAULT 0,
  crash INTEGER NOT NULL DEFAULT 0,
  stall INTEGER NOT NULL DEFAULT 0,
  hot INTEGER NOT NULL DEFAULT 0,
  shed INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 0 CHECK(published IN (0,1)),
  PRIMARY KEY(day,hour,sharer,version)
) WITHOUT ROWID;

-- The open day's load histograms (the time in each 2 % bin) for the p95, per processed hour and sharer digest, so the
-- waiting rows of someone who stops sharing can go. Deleted when the day closes.
CREATE TABLE stability_work_bins (
  day TEXT NOT NULL,
  hour TEXT NOT NULL,
  sharer TEXT NOT NULL,
  metric TEXT NOT NULL CHECK(metric IN ('cpu','dsp')),
  bin INTEGER NOT NULL,
  samples INTEGER NOT NULL,
  published INTEGER NOT NULL DEFAULT 0 CHECK(published IN (0,1)),
  PRIMARY KEY(day,hour,sharer,metric,bin)
) WITHOUT ROWID;

-- One UTC day's published figures, aggregates only: the shown batches so far, frozen once `closed`. Load in per mille,
-- `samples` in the logs' half-seconds. Hourly cleanup keeps 30 days.
CREATE TABLE stability_days (
  day TEXT PRIMARY KEY,
  closed INTEGER NOT NULL DEFAULT 0 CHECK(closed IN (0,1)),
  sharers INTEGER NOT NULL DEFAULT 0,
  members INTEGER NOT NULL DEFAULT 0,
  samples INTEGER NOT NULL DEFAULT 0,
  cpu_mean INTEGER,
  cpu_p95 INTEGER,
  dsp_mean INTEGER,
  dsp_p95 INTEGER,
  dropout_share REAL,
  freeze INTEGER NOT NULL DEFAULT 0,
  crash INTEGER NOT NULL DEFAULT 0,
  stall INTEGER NOT NULL DEFAULT 0,
  hot INTEGER NOT NULL DEFAULT 0,
  shed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;

-- A closed day's shown base versions: at least five counting members each, and none left that would single out fewer
-- than five outside them. Hourly cleanup keeps 30 days.
CREATE TABLE stability_cells (
  day TEXT NOT NULL,
  version TEXT NOT NULL,
  sharers INTEGER NOT NULL,
  samples INTEGER NOT NULL,
  freeze INTEGER NOT NULL DEFAULT 0,
  crash INTEGER NOT NULL DEFAULT 0,
  stall INTEGER NOT NULL DEFAULT 0,
  hot INTEGER NOT NULL DEFAULT 0,
  shed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(day,version)
) WITHOUT ROWID;
