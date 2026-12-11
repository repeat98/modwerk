-- The beta tester pool grows from 50 to 100 people, one pool for every machine (BETA_TESTER_LIMIT in
-- src/config/beta-invitation.ts holds the same number). Both pool triggers of 0076 and 0078 are recreated with the new
-- cap; the update trigger keeps the extra link's exemption. A Worker still on the old code keeps its own check at 50
-- until the deploy finishes, so this is safe to apply first.
DROP TRIGGER IF EXISTS beta_pool_update;
CREATE TRIGGER beta_pool_update BEFORE UPDATE OF beta_tester ON users
WHEN NEW.beta_tester=1 AND OLD.beta_tester=0 AND (SELECT COUNT(*) FROM users WHERE beta_tester=1)>=100
 AND NOT EXISTS(SELECT 1 FROM member_beta_invitations i JOIN beta_invitation_settings s ON s.id=1 AND s.extra_token=i.campaign_id WHERE i.user_id=NEW.id AND i.state='pending')
BEGIN SELECT RAISE(ABORT,'The beta tester pool is full.'); END;
DROP TRIGGER IF EXISTS beta_pool_insert;
CREATE TRIGGER beta_pool_insert BEFORE INSERT ON users
WHEN NEW.beta_tester=1 AND (SELECT COUNT(*) FROM users WHERE beta_tester=1)>=100
BEGIN SELECT RAISE(ABORT,'The beta tester pool is full.'); END;
