-- The member account a verified GitHub developer identity is linked to (#2546). Developer sign-in
-- (server/developer-auth.ts) makes its own users row keyed by the GitHub ID; until now a member reached it only through
-- a GitHub social sign-in with the same ID, so a maintainer who signs in with Google or email saw no modules on their
-- profile and earned no Maintainer badge. The member links them by name on the developer page (POST
-- /api/developer/auth/link), with both sessions on the request: the member's and the GitHub-verified developer's.
-- Verifying alone links nothing. One member per developer identity; linking from another member account moves it, the
-- developer session unlinks it, and account deletion removes the row. A rebuild of users, auth_accounts or this table
-- must drop and recreate member_developers, as 0045 does for its triggers.
CREATE TABLE developer_member_links (
  developer_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX developer_member_links_member ON developer_member_links(member_id);
-- Every developer identity a member acts as: the one matching their GitHub social sign-in, and the ones linked above.
-- Queries that let a member act as, or hear for, their developer identity read this view.
CREATE VIEW member_developers(member_id, developer_id) AS
  SELECT g.userId, d.id FROM auth_accounts g JOIN users d ON d.github_id=g.accountId WHERE g.providerId='github' AND d.github_id IS NOT NULL
  UNION SELECT member_id, developer_id FROM developer_member_links;
-- Push alerts follow the same link: recreated from migration 0045 with the view in place of the GitHub sign-in join.
DROP TRIGGER push_activity_fanout;
CREATE TRIGGER push_activity_fanout AFTER INSERT ON notifications
BEGIN
 INSERT OR IGNORE INTO push_deliveries(subscription_id,notification_id)
 SELECT s.id,NEW.id FROM push_subscriptions s JOIN users u ON u.id=s.user_id
 WHERE s.activity=1 AND u.email_verified=1 AND u.suspended=0 AND
 (s.user_id=NEW.user_id OR EXISTS(SELECT 1 FROM member_developers l WHERE l.member_id=s.user_id AND l.developer_id=NEW.user_id));
END;
