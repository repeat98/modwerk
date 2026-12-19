-- A member's bookmarked modules (the library ribbon and the Bookmarked page). Ids are community module ids: an Octatrack
-- module's own id, `<machine>-<id>` for every other machine. Account deletion and export cover the table.
CREATE TABLE module_bookmarks (
  user_id TEXT NOT NULL REFERENCES users(id),
  module_id TEXT NOT NULL CHECK(length(module_id) BETWEEN 1 AND 100),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id,module_id)
);
