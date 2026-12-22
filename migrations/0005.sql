CREATE TABLE escalation_policies(id TEXT PRIMARY KEY,circle_id TEXT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,category TEXT NOT NULL DEFAULT '*',stages TEXT NOT NULL,paused INTEGER NOT NULL DEFAULT 0,UNIQUE(circle_id,category));
CREATE TABLE escalation_events(id TEXT PRIMARY KEY,circle_id TEXT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,shift_id TEXT NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,stage INTEGER NOT NULL,created TEXT NOT NULL,acknowledged INTEGER NOT NULL DEFAULT 0,UNIQUE(shift_id,stage));
CREATE TABLE recurrence_exceptions(id TEXT PRIMARY KEY,template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,original_start TEXT NOT NULL,UNIQUE(template_id,original_start));
CREATE INDEX availability_circle_user ON availability(circle_id,user_id,start,end);
CREATE INDEX requests_circle_status ON requests(circle_id,kind,status);
CREATE INDEX ledger_circle_date ON ledger(circle_id,date);
