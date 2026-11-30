CREATE TABLE registrations (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  event_code TEXT NOT NULL,
  last_name  TEXT NOT NULL,
  first_name TEXT NOT NULL,
  phone_norm TEXT NOT NULL,
  email      TEXT,
  gender     TEXT,
  church     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX ux_event_phone ON registrations (event_code, phone_norm);
CREATE INDEX ix_event_created ON registrations (event_code, created_at);
