-- Octatrack modules an administrator paused from the site (server/module-pauses.ts), on top of the pauses written in
-- src/catalog/availability.ts. A paused module stays listed with its add button locked and this notice beside it;
-- builds, syncs and downloads refuse it until the row is deleted. No member data is stored.
CREATE TABLE module_pauses (
  module_id TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  detail TEXT NOT NULL,
  paused_at TEXT NOT NULL
);
