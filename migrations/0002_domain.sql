-- Single-owner records. All domain tables have sensitivity class never.
CREATE TABLE domain_records (
  resource TEXT NOT NULL,
  id TEXT NOT NULL,
  user_id INTEGER NOT NULL DEFAULT 1 CHECK (user_id = 1),
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (resource, id)
);
CREATE INDEX domain_records_date ON domain_records(resource, json_extract(payload, '$.date'));
CREATE INDEX domain_records_habit ON domain_records(resource, json_extract(payload, '$.habitId'));

CREATE TABLE domain_habit_versions (
  habit_id TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  user_id INTEGER NOT NULL DEFAULT 1 CHECK (user_id = 1),
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  PRIMARY KEY (habit_id, effective_date)
);
CREATE TABLE domain_habit_entries (
  habit_id TEXT NOT NULL,
  date TEXT NOT NULL,
  user_id INTEGER NOT NULL DEFAULT 1 CHECK (user_id = 1),
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (habit_id, date)
);
