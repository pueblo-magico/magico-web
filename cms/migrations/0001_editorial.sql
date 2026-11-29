CREATE TABLE cms_keys (
  digest TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  revoked_at INTEGER
);

CREATE TABLE cms_sessions (
  digest TEXT PRIMARY KEY,
  key_digest TEXT NOT NULL REFERENCES cms_keys(digest),
  expires_at INTEGER NOT NULL
);
CREATE INDEX cms_sessions_expiry ON cms_sessions(expires_at);

CREATE TABLE cms_login_limits (
  ip_digest TEXT PRIMARY KEY,
  bucket INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);

CREATE TABLE cms_entries (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('event','proposal')),
  slug TEXT NOT NULL,
  draft TEXT NOT NULL CHECK(json_valid(draft)),
  published TEXT CHECK(published IS NULL OR json_valid(published)),
  share_nonce TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  actor TEXT NOT NULL REFERENCES cms_keys(digest),
  action TEXT NOT NULL,
  UNIQUE(kind,slug)
);
CREATE INDEX cms_entries_published ON cms_entries(kind,slug) WHERE published IS NOT NULL;

CREATE TABLE cms_activity (
  id INTEGER PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES cms_entries(id),
  version INTEGER NOT NULL,
  actor TEXT NOT NULL REFERENCES cms_keys(digest),
  action TEXT NOT NULL,
  occurred_at INTEGER NOT NULL
);
CREATE TRIGGER cms_activity_create AFTER INSERT ON cms_entries BEGIN
  INSERT INTO cms_activity(entry_id,version,actor,action,occurred_at)
  VALUES (NEW.id,NEW.version,NEW.actor,NEW.action,NEW.updated_at);
END;
CREATE TRIGGER cms_activity_update AFTER UPDATE ON cms_entries BEGIN
  INSERT INTO cms_activity(entry_id,version,actor,action,occurred_at)
  VALUES (NEW.id,NEW.version,NEW.actor,NEW.action,NEW.updated_at);
END;
