CREATE TABLE email_frequency_survey (
  id INTEGER PRIMARY KEY CHECK(id=1),
  open INTEGER NOT NULL DEFAULT 0 CHECK(open IN (0,1))
);
INSERT INTO email_frequency_survey(id) VALUES(1);

CREATE TABLE email_frequency_survey_responses (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answer TEXT NOT NULL CHECK(answer IN ('too-often','about-right','not-often-enough','dismissed')),
  answered_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
