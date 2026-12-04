-- The member account that was signed in when a GitHub developer identity was verified (#2546). Developer sign-in
-- (server/developer-auth.ts) makes its own users row keyed by the GitHub ID; until now a member reached it only through
-- a GitHub social sign-in with the same ID, so a maintainer who signs in with Google or email saw no modules on their
-- profile and earned no Maintainer badge. Completing the verification while signed in records the link here: both sides
-- were proven in one browser tab, the member by their session and the developer by GitHub OAuth. One member per
-- developer identity; verifying again from another member account moves the link. Account deletion removes the row.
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
