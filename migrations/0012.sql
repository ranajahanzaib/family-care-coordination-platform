CREATE TABLE respite_coverage(request_id TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,shift_id TEXT NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,PRIMARY KEY(request_id,shift_id));
