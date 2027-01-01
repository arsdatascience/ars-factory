import { pool } from "../db/index.js";

export type GitSyncStatus = "synced" | "behind" | "ahead" | "diverged" | "conflict_risk";

export interface GitRepositoryRecord {
  id: number;
  repoFullName: string;
  systemSlug: string;
  defaultBranch: string;
  deployBranch: string;
  headCommitSha: string;
  prodCommitSha: string;
  lastSyncedAt: string | null;
}

export interface GitCollaboratorStateRecord {
  id: number;
  repoId: number;
  repoFullName: string;
  systemSlug: string;
  actorHandle: string;
  userName: string | null;
  branchName: string;
  commitSha: string;
  aheadBy: number;
  behindBy: number;
  dirtyFiles: number;
  touchedFiles: string[];
  source: string;
  syncStatus: GitSyncStatus;
  lastSeenAt: string;
}

export interface GitConflictOverlap {
  repoFullName: string;
  file: string;
  actors: string[];
}

function computeSyncStatus(aheadBy: number, behindBy: number, hasConflict: boolean): GitSyncStatus {
  if (hasConflict) return "conflict_risk";
  if (aheadBy > 0 && behindBy > 0) return "diverged";
  if (behindBy > 0) return "behind";
  if (aheadBy > 0) return "ahead";
  return "synced";
}

export async function recordGitHeartbeat(input: {
  repoFullName: string;
  actorHandle: string;
  branchName: string;
  commitSha: string;
  aheadBy?: number;
  behindBy?: number;
  dirtyFiles?: number;
  touchedFiles?: string[];
  source?: "github_webhook" | "github_api" | "ide_heartbeat";
}): Promise<void> {
  if (!pool) throw new Error("Database unavailable");
  let repoRes = await pool.query(`SELECT id FROM git_repositories WHERE tenant_id = app_active_tenant_id() AND repo_full_name = $1`, [input.repoFullName]);
  if (!repoRes.rowCount) {
    const slug = input.repoFullName.split("/").pop() || "coolify-core";
    repoRes = await pool.query(
      `INSERT INTO git_repositories (tenant_id, repo_full_name, system_slug) VALUES (app_active_tenant_id(), $1, $2) ON CONFLICT (tenant_id, repo_full_name) DO UPDATE SET system_slug = EXCLUDED.system_slug RETURNING id`,
      [input.repoFullName, slug.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 64)]
    );
  }
  const repoId = Number(repoRes.rows[0].id);

  const userRes = await pool.query(
    `SELECT id FROM team_users WHERE LOWER(email) = LOWER($1) OR LOWER(name) = LOWER($1) LIMIT 1`,
    [input.actorHandle]
  );
  const userId = userRes.rowCount ? Number(userRes.rows[0].id) : null;
  const aheadBy = Math.max(0, Number(input.aheadBy || 0));
  const behindBy = Math.max(0, Number(input.behindBy || 0));
  const dirtyFiles = Math.max(0, Number(input.dirtyFiles || 0));
  const touched = Array.isArray(input.touchedFiles) ? input.touchedFiles.slice(0, 50).map(String) : [];
  const syncStatus = computeSyncStatus(aheadBy, behindBy, false);

  await pool.query(
    `INSERT INTO git_collaborator_states
      (repo_id, user_id, actor_handle, branch_name, commit_sha, ahead_by, behind_by, dirty_files, touched_files, source, sync_status, last_seen_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, NOW())
     ON CONFLICT (repo_id, actor_handle, branch_name) DO UPDATE SET
       user_id = COALESCE(EXCLUDED.user_id, git_collaborator_states.user_id),
       commit_sha = EXCLUDED.commit_sha,
       ahead_by = EXCLUDED.ahead_by,
       behind_by = EXCLUDED.behind_by,
       dirty_files = EXCLUDED.dirty_files,
       touched_files = EXCLUDED.touched_files,
       source = EXCLUDED.source,
       sync_status = EXCLUDED.sync_status,
       last_seen_at = NOW()`,
    [
      repoId,
      userId,
      input.actorHandle.slice(0, 120),
      input.branchName.slice(0, 120),
      input.commitSha.slice(0, 64),
      aheadBy,
      behindBy,
      dirtyFiles,
      JSON.stringify(touched),
      input.source || "ide_heartbeat",
      syncStatus
    ]
  );
}

export async function syncGitRepositoriesFromCoolifyAndGithub(): Promise<{ syncedRepos: number }> {
  if (!pool) return { syncedRepos: 0 };
  const repos = await pool.query(`SELECT id, repo_full_name, system_slug, default_branch, deploy_branch FROM git_repositories`);
  const ghToken = process.env.GITHUB_TOKEN || "";
  let synced = 0;

  for (const r of repos.rows) {
    const depRes = await pool.query(
      `SELECT commit_sha FROM dora_deployment_events WHERE system_slug = $1 AND status = 'finished' AND commit_sha <> '' ORDER BY deployed_at DESC LIMIT 1`,
      [r.system_slug]
    );
    const prodSha = depRes.rowCount ? String(depRes.rows[0].commit_sha) : "";
    let headSha = prodSha;

    if (ghToken) {
      const ghHeaders = { Authorization: `Bearer ${ghToken}`, Accept: "application/vnd.github+json", "User-Agent": "ars-factory" };
      try {
        try {
          const metaRes = await fetch(`https://api.github.com/repos/${r.repo_full_name}`, { headers: ghHeaders, signal: AbortSignal.timeout(5000) });
          if (metaRes.ok) {
            const meta = (await metaRes.json()) as { default_branch?: string };
            if (meta.default_branch && meta.default_branch !== r.default_branch) {
              r.default_branch = meta.default_branch;
              await pool.query(`UPDATE git_repositories SET default_branch = $2 WHERE id = $1`, [r.id, meta.default_branch]);
            }
          }
        } catch {
          // keep configured default branch
        }
        const ghRes = await fetch(`https://api.github.com/repos/${r.repo_full_name}/branches?per_page=100`, {
          headers: ghHeaders,
          signal: AbortSignal.timeout(6000)
        });
        if (ghRes.ok) {
          const allBranches = (await ghRes.json()) as Array<{ name: string; commit?: { sha?: string } }>;
          const priority = (n: string) => (n === r.default_branch ? 0 : n === r.deploy_branch ? 1 : n === "staging" ? 2 : 3);
          const branches = [...allBranches].sort((a, b) => priority(a.name) - priority(b.name));
          const defBranch = branches.find((b) => b.name === r.default_branch);
          if (defBranch?.commit?.sha) headSha = defBranch.commit.sha;

          for (const br of branches.slice(0, 10)) {
            const brSha = br.commit?.sha || "";
            if (!brSha) continue;
            let actor = "github";
            let aheadBy = 0;
            let behindBy = 0;
            let touchedFiles: string[] = [];
            try {
              const cRes = await fetch(`https://api.github.com/repos/${r.repo_full_name}/commits/${brSha}`, {
                headers: ghHeaders,
                signal: AbortSignal.timeout(4000)
              });
              if (cRes.ok) {
                const cData = (await cRes.json()) as {
                  author?: { login?: string };
                  commit?: { author?: { name?: string; email?: string } };
                  files?: Array<{ filename?: string }>;
                };
                actor = cData.author?.login || cData.commit?.author?.email || cData.commit?.author?.name || "github";
                touchedFiles = (cData.files || []).map((f) => String(f.filename || "")).filter(Boolean).slice(0, 30);
              }
              if (br.name !== r.default_branch) {
                const cmpRes = await fetch(`https://api.github.com/repos/${r.repo_full_name}/compare/${r.default_branch}...${encodeURIComponent(br.name)}`, {
                  headers: ghHeaders,
                  signal: AbortSignal.timeout(4000)
                });
                if (cmpRes.ok) {
                  const cmp = (await cmpRes.json()) as { ahead_by?: number; behind_by?: number; files?: Array<{ filename?: string }> };
                  aheadBy = Number(cmp.ahead_by || 0);
                  behindBy = Number(cmp.behind_by || 0);
                  if (cmp.files?.length) touchedFiles = cmp.files.map((f) => String(f.filename || "")).filter(Boolean).slice(0, 30);
                }
              }
            } catch {
              // ignore per-branch detail error
            }
            await recordGitHeartbeat({
              repoFullName: String(r.repo_full_name),
              actorHandle: actor,
              branchName: br.name,
              commitSha: brSha,
              aheadBy,
              behindBy,
              dirtyFiles: 0,
              touchedFiles,
              source: "github_api"
            });
          }
        }
      } catch {
        // fallback to prodSha
      }
    }

    await pool.query(
      `UPDATE git_repositories
       SET prod_commit_sha = CASE WHEN $2 <> '' THEN $2 ELSE prod_commit_sha END,
           head_commit_sha = CASE WHEN $3 <> '' THEN $3 ELSE head_commit_sha END,
           last_synced_at = NOW()
       WHERE id = $1`,
      [r.id, prodSha, headSha]
    );
    synced++;
  }
  return { syncedRepos: synced };
}

export async function getGitTeamOverview(): Promise<{
  available: boolean;
  repositories: GitRepositoryRecord[];
  collaborators: GitCollaboratorStateRecord[];
  overlaps: GitConflictOverlap[];
}> {
  if (!pool) return { available: false, repositories: [], collaborators: [], overlaps: [] };
  const [repoRes, colRes] = await Promise.all([
    pool.query(`SELECT * FROM git_repositories ORDER BY system_slug ASC`),
    pool.query(`
      SELECT c.*, r.repo_full_name, r.system_slug, r.default_branch, u.name AS user_name
      FROM git_collaborator_states c
      JOIN git_repositories r ON r.id = c.repo_id
      LEFT JOIN team_users u ON u.id = c.user_id
      ORDER BY c.last_seen_at DESC
    `)
  ]);

  const fileMap = new Map<string, Set<string>>();
  const collaborators: GitCollaboratorStateRecord[] = colRes.rows.map((r: Record<string, unknown>) => {
    const files = Array.isArray(r.touched_files) ? r.touched_files.map(String) : [];
    const repoName = String(r.repo_full_name);
    const actor = String(r.actor_handle);
    const isDefaultBranch = String(r.branch_name) === String(r.default_branch);
    if (!isDefaultBranch) {
      for (const f of files) {
        const k = `${repoName}::${f}`;
        if (!fileMap.has(k)) fileMap.set(k, new Set());
        fileMap.get(k)!.add(actor);
      }
    }
    return {
      id: Number(r.id),
      repoId: Number(r.repo_id),
      repoFullName: repoName,
      systemSlug: String(r.system_slug),
      actorHandle: actor,
      userName: r.user_name ? String(r.user_name) : null,
      branchName: String(r.branch_name),
      commitSha: String(r.commit_sha || ""),
      aheadBy: Number(r.ahead_by || 0),
      behindBy: Number(r.behind_by || 0),
      dirtyFiles: Number(r.dirty_files || 0),
      touchedFiles: files,
      source: String(r.source),
      syncStatus: r.sync_status as GitSyncStatus,
      lastSeenAt: new Date(String(r.last_seen_at)).toISOString()
    };
  });

  const overlaps: GitConflictOverlap[] = [];
  const conflictFiles = new Set<string>();
  for (const [k, actors] of fileMap.entries()) {
    if (actors.size > 1) {
      const sep = k.indexOf("::");
      overlaps.push({ repoFullName: k.slice(0, sep), file: k.slice(sep + 2), actors: Array.from(actors) });
      conflictFiles.add(k);
    }
  }

  // Flag only branches that actually touch a file edited by more than one collaborator
  for (const c of collaborators) {
    if (c.touchedFiles.some((f) => conflictFiles.has(`${c.repoFullName}::${f}`)) && c.branchName !== (repoRes.rows.find((x: Record<string, unknown>) => Number(x.id) === c.repoId)?.default_branch ?? "main")) {
      c.syncStatus = "conflict_risk";
    }
  }

  return {
    available: true,
    repositories: repoRes.rows.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      repoFullName: String(r.repo_full_name),
      systemSlug: String(r.system_slug),
      defaultBranch: String(r.default_branch),
      deployBranch: String(r.deploy_branch || ""),
      headCommitSha: String(r.head_commit_sha || ""),
      prodCommitSha: String(r.prod_commit_sha || ""),
      lastSyncedAt: r.last_synced_at ? new Date(String(r.last_synced_at)).toISOString() : null
    })),
    collaborators,
    overlaps
  };
}
