-- Module authors hear when a module passes a download or like milestone (owner, 7 December 2026).
-- Each reached threshold is stored once per module, so a count that drops and climbs back stays quiet. The first run
-- records every threshold already passed without notifying (server/module-milestones.ts); `baseline` marks that run.
CREATE TABLE module_milestones (
 module_id TEXT NOT NULL,
 metric TEXT NOT NULL CHECK(metric IN ('downloads','likes','baseline')),
 threshold INTEGER NOT NULL CHECK(threshold>=0),
 reached_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(module_id,metric,threshold)
);
-- The bell gets a 'module_milestone' kind; `excerpt` holds '<metric>:<threshold>'. SQLite cannot widen a CHECK, so the
-- table is rebuilt as in migrations 0034, 0038 and 0045.
-- Pending device pushes reference notifications; they are delivered every minute, so clearing them here is harmless.
DELETE FROM push_deliveries WHERE notification_id IS NOT NULL;
-- Renaming a table makes SQLite re-check every trigger, so both push triggers are dropped here and recreated below.
DROP TRIGGER push_signup_fanout;
DROP TRIGGER push_activity_fanout;
CREATE TABLE notifications_v6 (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id),
 kind TEXT NOT NULL CHECK(kind IN ('reply','mention','bug_report','post_like','module_comment','module_rating','module_like','issue_comment','issue_resolved','issue_closed','issue_reopened','module_update','message','request_status','module_milestone')),
 actor_id TEXT REFERENCES users(id),
 thread_id TEXT REFERENCES forum_threads(id),
 post_id TEXT REFERENCES forum_posts(id),
 module_id TEXT,
 comment_id TEXT,
 issue_id TEXT REFERENCES issues(id) ON DELETE CASCADE,
 github_actor TEXT,
 excerpt TEXT,
 delivery_id TEXT,
 module_version TEXT,
 message_id TEXT REFERENCES messages(id) ON DELETE CASCADE,
 seen INTEGER NOT NULL DEFAULT 0 CHECK(seen IN (0,1)),
 emailed INTEGER NOT NULL DEFAULT 0 CHECK(emailed IN (0,1)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO notifications_v6(id,user_id,kind,actor_id,thread_id,post_id,module_id,comment_id,issue_id,github_actor,excerpt,delivery_id,module_version,message_id,seen,emailed,created_at)
SELECT id,user_id,kind,actor_id,thread_id,post_id,module_id,comment_id,issue_id,github_actor,excerpt,delivery_id,module_version,message_id,seen,emailed,created_at FROM notifications ORDER BY rowid;
DROP TABLE notifications;
ALTER TABLE notifications_v6 RENAME TO notifications;
CREATE INDEX notifications_user ON notifications(user_id,seen,created_at);
CREATE INDEX notifications_mail ON notifications(user_id,created_at) WHERE emailed=0;
CREATE INDEX notifications_comment ON notifications(comment_id) WHERE comment_id IS NOT NULL;
CREATE UNIQUE INDEX notifications_once ON notifications(user_id,kind,actor_id,COALESCE(post_id,module_id)) WHERE kind IN ('post_like','module_rating','module_like');
CREATE UNIQUE INDEX notifications_delivery ON notifications(user_id,delivery_id) WHERE delivery_id IS NOT NULL;
CREATE INDEX notifications_issue ON notifications(issue_id) WHERE issue_id IS NOT NULL;
CREATE INDEX notifications_post ON notifications(post_id,actor_id) WHERE post_id IS NOT NULL;
CREATE INDEX notifications_module ON notifications(module_id,actor_id) WHERE module_id IS NOT NULL;
CREATE INDEX notifications_message ON notifications(message_id) WHERE message_id IS NOT NULL;
-- push_signup_fanout unchanged from migration 0045, push_activity_fanout unchanged from migration 0112.
CREATE TRIGGER push_signup_fanout AFTER INSERT ON signup_events
BEGIN
 INSERT OR IGNORE INTO push_deliveries(subscription_id,signup_id)
 SELECT s.id,NEW.user_id FROM push_subscriptions s JOIN users u ON u.id=s.user_id
 WHERE s.signups=1 AND u.is_admin=1 AND u.email_verified=1 AND u.suspended=0;
END;
CREATE TRIGGER push_activity_fanout AFTER INSERT ON notifications
BEGIN
 INSERT OR IGNORE INTO push_deliveries(subscription_id,notification_id)
 SELECT s.id,NEW.id FROM push_subscriptions s JOIN users u ON u.id=s.user_id
 WHERE s.activity=1 AND u.email_verified=1 AND u.suspended=0 AND
 (s.user_id=NEW.user_id OR EXISTS(SELECT 1 FROM member_developers l WHERE l.member_id=s.user_id AND l.developer_id=NEW.user_id));
END;
