-- Module likes and bookmarks are one thing from 8 December 2026: every module a member liked is bookmarked, and the
-- bookmark count is the module's public count. The likes table is emptied, not dropped, so a Worker still running the
-- previous version during the deploy reads zero instead of failing; a later migration drops it.
INSERT INTO module_bookmarks(user_id,module_id)
  SELECT l.user_id,l.module_id FROM likes l JOIN users u ON u.id=l.user_id WHERE length(l.module_id) BETWEEN 1 AND 100
  ON CONFLICT DO NOTHING;
DELETE FROM likes;
