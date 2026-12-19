-- Separate from is_admin and public member roles. Milliseconds since the Unix epoch, exclusive.
ALTER TABLE users ADD COLUMN diagnostics_until INTEGER;
CREATE INDEX users_diagnostics_until ON users(diagnostics_until) WHERE diagnostics_until IS NOT NULL;

-- Suspension and account removal end a grant permanently, even if the account is later reinstated.
CREATE TRIGGER revoke_diagnostics_access AFTER UPDATE OF suspended,email_verified ON users
WHEN NEW.diagnostics_until IS NOT NULL AND (NEW.suspended=1 OR NEW.email_verified=0)
BEGIN
  UPDATE users SET diagnostics_until=NULL WHERE id=NEW.id;
END;
