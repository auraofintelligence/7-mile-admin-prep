-- 7 Mile workbench: accounts, working records and audit for a forming community.
-- No member, share or identity registers are held here. Those stay with the
-- registered entities once custody is agreed.

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('reserved','active','disabled')),
  password_salt TEXT,
  password_verifier TEXT,
  created_utc TEXT NOT NULL,
  activated_utc TEXT,
  last_login_utc TEXT
);

CREATE TABLE sessions (
  digest TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  created_epoch INTEGER NOT NULL,
  expires_epoch INTEGER NOT NULL
);
CREATE INDEX sessions_account ON sessions(account_id);

CREATE TABLE invites (
  digest TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  expires_epoch INTEGER NOT NULL,
  redeemed_epoch INTEGER,
  created_by TEXT NOT NULL,
  created_utc TEXT NOT NULL
);

CREATE TABLE login_attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires_epoch INTEGER NOT NULL
);

-- Working state layered over the seeded plan (task definitions live in code).
CREATE TABLE task_state (
  task_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'To do',
  owner TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  updated_utc TEXT NOT NULL,
  updated_by TEXT NOT NULL
);

CREATE TABLE desk_state (
  desk TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'Webmaster holding',
  holder TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  updated_utc TEXT NOT NULL,
  updated_by TEXT NOT NULL
);

CREATE TABLE formation_state (
  entity TEXT NOT NULL,
  step TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Not started',
  evidence TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  updated_utc TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  PRIMARY KEY (entity, step)
);

-- Decisions, meetings, grants and notes. share_scope starts at 'committee'.
-- 'public' and 'island' are only reachable through an approved consent.
CREATE TABLE records (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('decision','meeting','grant','note')),
  desk TEXT NOT NULL,
  entity TEXT NOT NULL CHECK (entity IN ('founding','community','commercial')),
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'Draft',
  share_scope TEXT NOT NULL DEFAULT 'committee' CHECK (share_scope IN ('committee','public','island')),
  version INTEGER NOT NULL DEFAULT 1,
  created_utc TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_utc TEXT NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE INDEX records_kind ON records(kind, updated_utc);

CREATE TABLE consents (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL REFERENCES records(id),
  scope TEXT NOT NULL CHECK (scope IN ('public','island')),
  reason TEXT NOT NULL DEFAULT '',
  requested_by TEXT NOT NULL,
  requested_utc TEXT NOT NULL,
  outcome TEXT NOT NULL DEFAULT 'pending' CHECK (outcome IN ('pending','approved','declined','withdrawn')),
  decided_by TEXT,
  decided_utc TEXT,
  decision_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX consents_record ON consents(record_id);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_utc TEXT NOT NULL,
  updated_by TEXT NOT NULL
);

CREATE TABLE audit (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  at_utc TEXT NOT NULL,
  actor_id TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  resource_kind TEXT NOT NULL,
  resource_id TEXT,
  detail TEXT NOT NULL DEFAULT ''
);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
