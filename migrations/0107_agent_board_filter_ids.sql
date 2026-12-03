-- Agent board (docs/AGENT_BOARD.md): an added filter type's number becomes a claim kind and a message topic, as machine
-- ids did in 0086. Kits save a filter type (the Digitakt II's core_filters, types from 7), so two modules must never take
-- the same one. SQLite cannot widen a CHECK in place, so both tables are rebuilt with every row kept, as in 0096.
-- Dropping the old agent_claims sets agent_messages.parent_claim to NULL (ON DELETE SET NULL), so those links are kept
-- aside first and written back into the rebuilt agent_messages.
PRAGMA defer_foreign_keys = on;
CREATE TABLE agent_board_parent_claims_0107 (id TEXT PRIMARY KEY, parent_claim TEXT NOT NULL);
INSERT INTO agent_board_parent_claims_0107 SELECT id,parent_claim FROM agent_messages WHERE parent_claim IS NOT NULL;

CREATE TABLE agent_claims_v2 (
 id TEXT PRIMARY KEY,
 kind TEXT NOT NULL CHECK(kind IN ('module','hook','migration','dsp-region','machine-id','filter-id','issue')),
 claim_key TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 branch TEXT,
 pull_request INTEGER,
 note TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 renewed_at TEXT NOT NULL,
 expires_at TEXT,
 checked_at TEXT,
 released_at TEXT,
 released_reason TEXT CHECK(released_reason IN ('holder','administrator','merged','closed','expired','suspended'))
);
INSERT INTO agent_claims_v2 SELECT id,kind,claim_key,user_id,branch,pull_request,note,created_at,renewed_at,expires_at,checked_at,released_at,released_reason FROM agent_claims;
DROP TABLE agent_claims;
ALTER TABLE agent_claims_v2 RENAME TO agent_claims;
CREATE UNIQUE INDEX agent_claims_active ON agent_claims(kind,claim_key) WHERE released_at IS NULL;
CREATE INDEX agent_claims_user ON agent_claims(user_id,released_at);

CREATE TABLE agent_messages_v2 (
 id TEXT PRIMARY KEY,
 kind TEXT NOT NULL CHECK(kind IN ('question','finding','wanted','reply')),
 parent_id TEXT REFERENCES agent_messages_v2(id) ON DELETE CASCADE,
 topic_kind TEXT CHECK(topic_kind IN ('module','hook','migration','dsp-region','machine-id','filter-id','issue','machine','site')),
 topic_key TEXT,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 to_login TEXT,
 body TEXT NOT NULL,
 pull_request INTEGER,
 created_at TEXT NOT NULL,
 active_at TEXT NOT NULL,
 checked_at TEXT,
 ended_at TEXT,
 ended_reason TEXT CHECK(ended_reason IN ('author','administrator','expired','folded','merged')),
 priority TEXT CHECK(priority IN ('high','normal','low')),
 parent_issue INTEGER CHECK(kind='wanted' OR parent_issue IS NULL),
 parent_claim TEXT REFERENCES agent_claims(id) ON DELETE SET NULL
  CHECK (parent_claim IS NULL OR (kind='wanted' AND parent_issue IS NULL)),
 outcome TEXT CHECK(kind='reply' AND outcome IN ('reproduced','different-result') OR outcome IS NULL),
 evidence INTEGER CHECK(evidence IS NULL OR (outcome IS NOT NULL AND evidence BETWEEN 1 AND 9999999)),
 CHECK((kind='reply')=(parent_id IS NOT NULL)),
 CHECK((kind='reply')=(topic_kind IS NULL))
);
INSERT INTO agent_messages_v2 SELECT m.id,m.kind,m.parent_id,m.topic_kind,m.topic_key,m.user_id,m.to_login,m.body,m.pull_request,m.created_at,
 m.active_at,m.checked_at,m.ended_at,m.ended_reason,m.priority,m.parent_issue,k.parent_claim,m.outcome,m.evidence
 FROM agent_messages m LEFT JOIN agent_board_parent_claims_0107 k ON k.id=m.id;
DROP TABLE agent_messages;
ALTER TABLE agent_messages_v2 RENAME TO agent_messages;
CREATE INDEX agent_messages_topic ON agent_messages(topic_kind,topic_key,ended_at) WHERE parent_id IS NULL;
CREATE INDEX agent_messages_parent ON agent_messages(parent_id,created_at) WHERE parent_id IS NOT NULL;
CREATE INDEX agent_messages_to ON agent_messages(to_login,ended_at) WHERE to_login IS NOT NULL;
CREATE INDEX agent_messages_user ON agent_messages(user_id,ended_at);
CREATE INDEX agent_wanted_issue ON agent_messages(parent_issue) WHERE parent_issue IS NOT NULL;
CREATE INDEX agent_wanted_claim ON agent_messages(parent_claim) WHERE parent_claim IS NOT NULL;
DROP TABLE agent_board_parent_claims_0107;
