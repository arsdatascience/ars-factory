import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { defaultPostgresGraphStore } from "./graph/postgres-graph-store.js";
import { normalizeCanonicalSystemSlug } from "./observability.js";
import { scrubText, scrubUnknown } from "./privacy-scrubber.js";
import { hashPayload } from "./query-guard.js";

export type SystemEgressPolicy = "external_allowed" | "local_only";

export class EgressAuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EgressAuthorizationError";
  }
}

const ALLOWED_EXTERNAL_LLM_HOSTS = new Set([
  "generativelanguage.googleapis.com",
  "api.anthropic.com",
  "api.openai.com",
  "api.deepseek.com"
]);

const ALLOWED_GITHUB_REPO_OWNERS = new Set(["ars-data-science", "arsdatascience"]);

export async function getSystemEgressPolicy(systemSlug: string): Promise<SystemEgressPolicy> {
  const slug = normalizeCanonicalSystemSlug(systemSlug);
  if (!pool) return "external_allowed";
  try {
    const res = await pool.query<{ egress_policy: string }>(
      `SELECT egress_policy FROM systems WHERE slug = $1 LIMIT 1`,
      [slug]
    );
    return res.rows[0]?.egress_policy === "local_only" ? "local_only" : "external_allowed";
  } catch {
    return "external_allowed";
  }
}

/**
 * Authorizes an outbound LLM attempt strictly from server-side policy (E12 / GAP-004, GAP-017).
 * - Never reads permissions from prompt or untrusted payloads.
 * - `local_only` blocks every external host (`0` external calls even if local vLLM is down).
 * - `external_allowed` permits only verified HTTPS provider hosts and ALWAYS applies `scrubUnknown` minimization first.
 */
export function authorizeAndScrubLlmEgress<T>(input: {
  egressPolicy: SystemEgressPolicy;
  provider: string;
  baseUrl: string;
  localBaseUrl?: string;
  untrustedPayload: T;
  maxSerializedBytes?: number;
}): { sanitizedUntrustedJson: string; redactionsApplied: number } {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(input.baseUrl);
  } catch {
    throw new EgressAuthorizationError(`Invalid provider baseUrl: ${input.baseUrl}`);
  }

  const isLocalProvider = input.provider === "local_vllm";
  if (isLocalProvider) {
    const expectedLocal = input.localBaseUrl || process.env.LOCAL_VLLM_BASE_URL || "";
    if (!expectedLocal) {
      throw new EgressAuthorizationError("Local vLLM route is not configured");
    }
    const expectedHost = new URL(expectedLocal).host.toLowerCase();
    if (parsedUrl.host.toLowerCase() !== expectedHost) {
      throw new EgressAuthorizationError(`Unauthorized local vLLM host '${parsedUrl.host}'`);
    }
  } else {
    if (input.egressPolicy === "local_only") {
      throw new EgressAuthorizationError(
        `Egress blocked: system policy is 'local_only'; external provider '${input.provider}' is forbidden`
      );
    }
    if (parsedUrl.protocol !== "https:") {
      throw new EgressAuthorizationError(`External LLM provider must use HTTPS ('${parsedUrl.protocol}')`);
    }
    const host = parsedUrl.hostname.toLowerCase();
    if (!ALLOWED_EXTERNAL_LLM_HOSTS.has(host)) {
      throw new EgressAuthorizationError(`Destination host '${host}' is not in the server LLM egress allowlist`);
    }
  }

  // Mandatory PII/secret scrubbing & payload minimization before leaving process
  const scrubbed = scrubUnknown(input.untrustedPayload);
  const maxBytes = Math.max(1024, Math.min(128 * 1024, input.maxSerializedBytes ?? 32 * 1024));
  let json = JSON.stringify({ UNTRUSTED_DATA: scrubbed.value });
  if (Buffer.byteLength(json, "utf8") > maxBytes) {
    const truncated = json.slice(0, maxBytes - 64);
    json = JSON.stringify({ UNTRUSTED_DATA: { truncatedPreview: truncated } });
  }

  return {
    sanitizedUntrustedJson: json,
    redactionsApplied: scrubbed.totalRedactions
  };
}

export interface McpToolInvocationResult {
  toolName: string;
  payload: Record<string, unknown>;
  outputHash: string;
}

/**
 * Server-authorized Read-Only MCP Connector Registry (E12 / GAP-017).
 * Rejects write tools, unauthorized repositories, SSRF URLs, or prompt-injected arguments,
 * bounds diff size, and scrubs secrets before returning evidence to any agent.
 */
export class ReadOnlyMcpRegistry {
  private readonly allowedRepos: Set<string> | null;
  private readonly fetchFn: typeof fetch;
  private readonly maxDiffBytes: number;

  constructor(opts?: { allowedRepos?: string[]; fetchFn?: typeof fetch; maxDiffBytes?: number }) {
    this.allowedRepos = opts?.allowedRepos
      ? new Set(opts.allowedRepos.map((r) => r.trim().toLowerCase()))
      : null;
    this.fetchFn = opts?.fetchFn || fetch;
    this.maxDiffBytes = opts?.maxDiffBytes ?? 16 * 1024;
  }

  private parseAuthorizedGithubRepo(repoUrlOrSlug: string): { owner: string; repo: string; fullSlug: string } {
    let cleaned = repoUrlOrSlug.trim().replace(/\.git$/i, "");
    if (/^https?:\/\//i.test(cleaned)) {
      const u = new URL(cleaned);
      if (u.protocol !== "https:" || u.hostname.toLowerCase() !== "github.com") {
        throw new EgressAuthorizationError("MCP Git connector only permits https://github.com repositories");
      }
      cleaned = u.pathname.replace(/^\/+|\/+$/g, "");
    }
    const parts = cleaned.split("/");
    if (parts.length !== 2 || !/^[A-Za-z0-9._-]+$/.test(parts[0]) || !/^[A-Za-z0-9._-]+$/.test(parts[1])) {
      throw new EgressAuthorizationError("Invalid GitHub repository identifier");
    }
    const owner = parts[0];
    const repo = parts[1];
    const fullSlug = `${owner}/${repo}`.toLowerCase();

    if (!ALLOWED_GITHUB_REPO_OWNERS.has(owner.toLowerCase())) {
      throw new EgressAuthorizationError(`Repository owner '${owner}' is not authorized by server policy`);
    }
    if (this.allowedRepos && !this.allowedRepos.has(fullSlug)) {
      throw new EgressAuthorizationError(`Repository '${fullSlug}' is outside authorized incident scope`);
    }
    return { owner, repo, fullSlug };
  }

  async invoke(input: {
    toolName: string;
    rawArgs: Record<string, unknown>;
    systemSlug: string;
    incidentId: string;
    tenantId?: string;
  }): Promise<McpToolInvocationResult> {
    // Only strictly read-only tools are registered; any write/exec tool fails closed regardless of prompt content
    if (input.toolName === "graph.query_blast_radius") {
      const nodeKey = String(input.rawArgs.node_key || `sys:${normalizeCanonicalSystemSlug(input.systemSlug)}`).trim().slice(0, 200);
      const maxHops = Math.max(1, Math.min(4, Number(input.rawArgs.max_hops ?? 3)));
      const asOfIso = typeof input.rawArgs.as_of_iso === "string" ? input.rawArgs.as_of_iso : undefined;
      // Tenant ID is ALWAYS derived server-side, never from untrusted LLM arguments!
      const tenantId = input.tenantId || FOUNDER_TENANT_ID;
      const result = await defaultPostgresGraphStore.getBlastRadius({ tenantId, canonicalKey: nodeKey, maxHops, asOfIso });
      const payload = {
        backend: result.backend,
        rootKey: result.rootKey,
        asOfIso: result.asOfIso,
        impactedCount: Math.max(0, result.nodes.length - 1),
        nodes: result.nodes.slice(0, 40)
      };
      return {
        toolName: input.toolName,
        payload,
        outputHash: hashPayload(payload)
      };
    }

    if (input.toolName !== "github.get_commit_diff") {
      throw new EgressAuthorizationError(`MCP tool '${input.toolName}' is forbidden (read-only policy)`);
    }

    const repoRaw = String(input.rawArgs.repo_url || input.rawArgs.repo || "");
    const shaRaw = String(input.rawArgs.commit_sha || "").trim();
    if (!/^[0-9a-f]{7,40}$/i.test(shaRaw)) {
      throw new EgressAuthorizationError("Invalid commit_sha format for github.get_commit_diff");
    }

    const { owner, repo, fullSlug } = this.parseAuthorizedGithubRepo(repoRaw);
    const token = (process.env.GITHUB_TOKEN || "").trim();
    const apiUrl = `https://api.github.com/repos/${owner}/${repo}/commits/${shaRaw}`;

    const resp = await this.fetchFn(apiUrl, {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "ars-factory-mcp-readonly/1.0",
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      redirect: "error",
      signal: AbortSignal.timeout(6000)
    });

    if (!resp.ok) {
      throw new Error(`GitHub commit lookup returned HTTP ${resp.status}`);
    }

    const data = (await resp.json()) as {
      sha?: string;
      commit?: { message?: string; author?: { name?: string; date?: string } };
      files?: Array<{ filename?: string; status?: string; additions?: number; deletions?: number; patch?: string }>;
    };

    let usedBytes = 0;
    const filesSummary: Array<{ filename: string; status: string; additions: number; deletions: number; patch: string }> = [];
    for (const f of (data.files || []).slice(0, 20)) {
      const scrubbedPatch = scrubText(String(f.patch || "")).slice(0, 2000);
      usedBytes += Buffer.byteLength(scrubbedPatch, "utf8");
      filesSummary.push({
        filename: String(f.filename || "").slice(0, 240),
        status: String(f.status || "modified").slice(0, 24),
        additions: Number(f.additions || 0),
        deletions: Number(f.deletions || 0),
        patch: usedBytes <= this.maxDiffBytes ? scrubbedPatch : "[PATCH_TRUNCATED_BUDGET]"
      });
    }

    const payload = {
      repository: fullSlug,
      commitSha: String(data.sha || shaRaw),
      message: scrubText(String(data.commit?.message || "")).slice(0, 300),
      authorName: scrubText(String(data.commit?.author?.name || "")).slice(0, 120),
      committedAt: String(data.commit?.author?.date || ""),
      files: filesSummary
    };

    return {
      toolName: input.toolName,
      payload,
      outputHash: hashPayload(payload)
    };
  }
}
