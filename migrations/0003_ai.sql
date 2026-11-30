CREATE TABLE ai_memory_settings (
  owner_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1))
);

CREATE TABLE ai_memory (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('preference','availability','goal','routine','skill','constraint','progress')),
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 1000),
  visibility TEXT NOT NULL CHECK (visibility IN ('private','summary')),
  updated_at INTEGER NOT NULL
);
CREATE INDEX ai_memory_owner ON ai_memory(owner_id, updated_at DESC);

CREATE TABLE ai_proposals (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  action TEXT NOT NULL,
  payload TEXT NOT NULL,
  preview TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending','applying','applied','undone','failed')),
  expires_at INTEGER NOT NULL,
  result_id TEXT,
  created_at INTEGER NOT NULL,
  changed_at INTEGER NOT NULL
);
CREATE INDEX ai_proposals_owner_state ON ai_proposals(owner_id, state, expires_at);

CREATE TABLE ai_usage (
  day TEXT PRIMARY KEY,
  used INTEGER NOT NULL
);
CREATE TABLE ai_provider_status (
  model TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  checked_at INTEGER NOT NULL
);
