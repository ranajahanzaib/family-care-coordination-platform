ALTER TABLE requests ADD COLUMN alternative_shift_id TEXT REFERENCES shifts(id) ON DELETE SET NULL;
