ALTER TABLE availability ADD COLUMN private INTEGER NOT NULL DEFAULT 1;
ALTER TABLE circles ADD COLUMN retention_days INTEGER NOT NULL DEFAULT 365 CHECK(retention_days BETWEEN 30 AND 3650);
ALTER TABLE notifications ADD COLUMN created TEXT NOT NULL DEFAULT '';
UPDATE notifications SET created=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE created='';
