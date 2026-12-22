-- Set-based device logs have no Octatrack boot history. Backfill them independently without
-- reopening published Octatrack days. Each finished hour commits its cursor and rows together.
CREATE TABLE stability_machine_hours (
  hour TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  done_at TEXT
) WITHOUT ROWID;

-- One digest per log record. No set, report, account, keys or device identifiers.
CREATE TABLE stability_machine_seen (
  digest TEXT PRIMARY KEY,
  day TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX stability_machine_seen_day ON stability_machine_seen(day);

-- Each stream waits for its own five eligible members. Only anonymous sums move to the
-- daily table. Unpublished rows are discarded at UTC day close.
CREATE TABLE stability_machine_work (
  day TEXT NOT NULL,
  machine TEXT NOT NULL,
  stream TEXT NOT NULL CHECK(stream IN ('log','timing','readings')),
  sharer TEXT NOT NULL,
  member INTEGER NOT NULL CHECK(member IN (0,1)),
  sums TEXT NOT NULL,
  PRIMARY KEY(day,machine,stream,sharer)
) WITHOUT ROWID;
CREATE TABLE stability_machine_days (
  machine TEXT NOT NULL,
  day TEXT NOT NULL,
  stream TEXT NOT NULL CHECK(stream IN ('log','timing','readings')),
  sums TEXT NOT NULL,
  PRIMARY KEY(machine,day,stream)
) WITHOUT ROWID;
