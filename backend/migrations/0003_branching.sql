-- Reconstruit la table : le téléphone devient facultatif + nouvelles colonnes.
CREATE TABLE registrations_new (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  event_code   TEXT NOT NULL,
  last_name    TEXT NOT NULL,
  first_name   TEXT NOT NULL,
  phone_norm   TEXT,
  email        TEXT,
  gender       TEXT,
  church       TEXT,
  days         TEXT,
  is_adventist INTEGER,
  religion     TEXT,
  wants_study  INTEGER,
  gift         TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO registrations_new (id,event_code,last_name,first_name,phone_norm,email,gender,church,days,created_at)
  SELECT id,event_code,last_name,first_name,phone_norm,email,gender,church,days,created_at FROM registrations;
DROP TABLE registrations;
ALTER TABLE registrations_new RENAME TO registrations;
CREATE UNIQUE INDEX ux_event_phone ON registrations (event_code, phone_norm);
CREATE INDEX ix_event_created ON registrations (event_code, created_at);
