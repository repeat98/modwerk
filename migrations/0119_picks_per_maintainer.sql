-- Picks (server/maintainer-picks.ts): a device may name several maintainers (machine.json `deviceMaintainers`), so each
-- keeps their own row per device. A row counts only while its author's current GitHub login is listed for the device.
CREATE TABLE maintainer_picks_next (
  device TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module_ids TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (device, user_id)
);
INSERT INTO maintainer_picks_next (device, user_id, module_ids, updated_at)
  SELECT device, user_id, module_ids, updated_at FROM maintainer_picks;
DROP TABLE maintainer_picks;
ALTER TABLE maintainer_picks_next RENAME TO maintainer_picks;
