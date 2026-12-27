-- Match BETA_TESTER_LIMIT. Retain the existing extra invitation exception.
-- During deployment the previous Worker continues to enforce its lower limit.
DROP TRIGGER IF EXISTS beta_pool_update;
CREATE TRIGGER beta_pool_update BEFORE UPDATE OF beta_tester ON users
WHEN NEW.beta_tester=1 AND OLD.beta_tester=0 AND (SELECT COUNT(*) FROM users WHERE beta_tester=1)>=200
 AND NOT EXISTS(SELECT 1 FROM member_beta_invitations i JOIN beta_invitation_settings s ON s.id=1 AND s.extra_token=i.campaign_id WHERE i.user_id=NEW.id AND i.state='pending')
BEGIN SELECT RAISE(ABORT,'The beta tester pool is full.'); END;
DROP TRIGGER IF EXISTS beta_pool_insert;
CREATE TRIGGER beta_pool_insert BEFORE INSERT ON users
WHEN NEW.beta_tester=1 AND (SELECT COUNT(*) FROM users WHERE beta_tester=1)>=200
BEGIN SELECT RAISE(ABORT,'The beta tester pool is full.'); END;
