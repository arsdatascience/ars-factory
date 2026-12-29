-- 014-git-team-sync.sql
-- Git Team Version Tracking, GitHub Sync & Merge Conflict Radar

CREATE TABLE IF NOT EXISTS git_repositories (
  id SERIAL PRIMARY KEY,
  repo_full_name VARCHAR(160) NOT NULL UNIQUE,
  system_slug VARCHAR(64) NOT NULL,
  default_branch VARCHAR(64) NOT NULL DEFAULT 'main',
  head_commit_sha VARCHAR(64) NOT NULL DEFAULT '',
  prod_commit_sha VARCHAR(64) NOT NULL DEFAULT '',
  last_synced_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS git_collaborator_states (
  id BIGSERIAL PRIMARY KEY,
  repo_id INTEGER NOT NULL REFERENCES git_repositories(id) ON DELETE CASCADE,
  user_id BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  actor_handle VARCHAR(120) NOT NULL,
  branch_name VARCHAR(120) NOT NULL DEFAULT 'main',
  commit_sha VARCHAR(64) NOT NULL DEFAULT '',
  ahead_by INTEGER NOT NULL DEFAULT 0 CHECK (ahead_by >= 0),
  behind_by INTEGER NOT NULL DEFAULT 0 CHECK (behind_by >= 0),
  dirty_files INTEGER NOT NULL DEFAULT 0 CHECK (dirty_files >= 0),
  touched_files JSONB NOT NULL DEFAULT '[]'::jsonb,
  source VARCHAR(24) NOT NULL DEFAULT 'github_api' CHECK (source IN ('github_webhook', 'github_api', 'ide_heartbeat')),
  sync_status VARCHAR(24) NOT NULL DEFAULT 'synced' CHECK (sync_status IN ('synced', 'behind', 'ahead', 'diverged', 'conflict_risk')),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_git_collab_repo_actor_branch UNIQUE (repo_id, actor_handle, branch_name)
);

CREATE INDEX IF NOT EXISTS idx_git_collab_repo ON git_collaborator_states(repo_id, sync_status);

INSERT INTO git_repositories (repo_full_name, system_slug, default_branch) VALUES
  ('arsdatascience/ars-factory', 'ars-factory', 'main'),
  ('ars-data-science/insight-clinico', 'insight-clinico', 'main'),
  ('ars-data-science/cont-digital', 'cont-digital', 'main'),
  ('arsdatascience/legalpro360', 'legalpro', 'main'),
  ('arsdatascience/cidade-do-agro', 'cidade-do-agro', 'main')
ON CONFLICT (repo_full_name) DO NOTHING;
