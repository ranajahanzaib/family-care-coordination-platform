CREATE TABLE rate_limits(key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX tokens_expiry ON tokens(expires);
CREATE INDEX sessions_expiry ON sessions(expires);
