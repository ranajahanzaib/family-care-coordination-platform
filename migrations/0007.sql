ALTER TABLE templates ADD COLUMN required_count INTEGER NOT NULL DEFAULT 1 CHECK(required_count BETWEEN 1 AND 10);
ALTER TABLE shifts ADD COLUMN required_count INTEGER NOT NULL DEFAULT 1 CHECK(required_count BETWEEN 1 AND 10);
CREATE TABLE shift_assignments(shift_id TEXT NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id),PRIMARY KEY(shift_id,user_id));
INSERT INTO shift_assignments SELECT id,assignee FROM shifts WHERE assignee IS NOT NULL AND status IN ('assigned','completed');
CREATE INDEX shift_assignments_user ON shift_assignments(user_id,shift_id);
