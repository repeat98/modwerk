-- Picks (#picks, server/maintainer-picks.ts): the modules a device's maintainer recommends, in their order. One row per
-- device; it counts only while its author's current GitHub login is the device's `deviceMaintainer` in machine.json.
CREATE TABLE maintainer_picks (
  device TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module_ids TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
