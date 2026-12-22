ALTER TABLE notification_preferences ADD COLUMN digest_day INTEGER NOT NULL DEFAULT 1;
ALTER TABLE notification_preferences ADD COLUMN digest_time TEXT NOT NULL DEFAULT '09:00';
ALTER TABLE notification_preferences ADD COLUMN zone TEXT NOT NULL DEFAULT 'UTC';
ALTER TABLE notification_preferences ADD COLUMN quiet_start TEXT NOT NULL DEFAULT '22:00';
ALTER TABLE notification_preferences ADD COLUMN quiet_end TEXT NOT NULL DEFAULT '08:00';
CREATE TABLE weekly_digests(id TEXT PRIMARY KEY,circle_id TEXT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id),week TEXT NOT NULL,content TEXT NOT NULL,created TEXT NOT NULL,UNIQUE(circle_id,user_id,week));
