#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { scrubTextWithReport, scrubUnknown, stripUrlCredentials, type ScrubFinding } from "../services/privacy-scrubber.js";

export interface CliIo {
  stdin?: string;
  cwd?: string;
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
  stdout: (line: string) => void;
  stderr: (line: string) => void;
}

function runGit(args: string[], cwd: string): string {
  try {
    return execFileSync("git", args, {
      cwd,
      stdio: ["ignore", "pipe", "ignore"],
      encoding: "utf8"
    }).trim();
  } catch {
    return "";
  }
}

export function resolveGitReleaseMetadata(cwd: string, requestedRef?: string, repoUrlOverride?: string): {
  commitSha: string;
  branch: string;
  author: string;
  repoUrl: string;
  changedFiles: string[];
  shallowHistory: boolean;
} {
  const ref = (requestedRef || "HEAD").trim();
  // Dereference annotated tags (`<ref>^{commit}`) to canonical commit SHA (fixes GAP-039)
  const resolvedSha = runGit(["rev-parse", "--verify", `${ref}^{commit}`], cwd) || (requestedRef ? ref : "");
  const author = resolvedSha ? runGit(["log", "-1", "--pretty=format:%an", resolvedSha], cwd) : "";
  const branch = runGit(["rev-parse", "--abbrev-ref", "HEAD"], cwd);
  const rawRemote = repoUrlOverride || runGit(["config", "--get", "remote.origin.url"], cwd);
  const repoUrl = stripUrlCredentials(rawRemote);
  const shallowOut = runGit(["rev-parse", "--is-shallow-repository"], cwd).toLowerCase();
  const shallowHistory = shallowOut === "true";
  const diffRaw = resolvedSha ? runGit(["diff-tree", "--root", "--no-commit-id", "--name-only", "-r", resolvedSha], cwd) : "";
  const changedFiles = diffRaw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 50);

  return {
    commitSha: resolvedSha,
    branch,
    author,
    repoUrl,
    changedFiles,
    shallowHistory
  };
}

function collectMapFiles(rootDir: string): string[] {
  const results: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith(".map")) results.push(full);
    }
  };
  walk(rootDir);
  return results.sort();
}

function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i++) {
    const tok = args[i];
    if (tok === "--dry-run" || tok === "--fail-on-pii" || tok === "--help" || tok === "-h") {
      flags[tok.replace(/^-+/, "")] = true;
    } else if (tok.startsWith("--") || /^-[srke]$/.test(tok)) {
      const key =
        tok === "-s"
          ? "service"
          : tok === "-r"
          ? "release"
          : tok === "-e"
          ? "env"
          : tok === "-k"
          ? "api-key"
          : tok.replace(/^--+/, "");
      const next = args[i + 1];
      if (next !== undefined && !next.startsWith("-")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(tok);
    }
  }
  return { positional, flags };
}

export async function runObsCli(argv: string[], io: CliIo): Promise<number> {
  const cmd = argv[0];
  const env = io.env || process.env;
  const cwd = io.cwd || process.cwd();
  const httpFetch = io.fetchFn || fetch;

  if (!cmd || cmd === "--help" || cmd === "-h") {
    io.stdout("ars-obs-cli — Comandos: test-scrub | upload-sourcemaps | deploy-marker");
    return 0;
  }

  const { positional, flags } = parseFlags(argv.slice(1));

  if (cmd === "test-scrub") {
    const fileArg = positional[0];
    let rawContent = "";
    if (fileArg) {
      const fullPath = resolve(cwd, fileArg);
      if (!existsSync(fullPath) || !statSync(fullPath).isFile()) {
        io.stderr("Erro: arquivo de entrada não encontrado.");
        return 2;
      }
      rawContent = readFileSync(fullPath, "utf8");
    } else {
      rawContent = io.stdin ?? "";
    }

    if (!rawContent.trim()) {
      io.stdout("Entrada vazia (0 ocorrências detectadas).");
      return 0;
    }

    let totalRedactions = 0;
    let findings: ScrubFinding[] = [];
    try {
      const parsed: unknown = JSON.parse(rawContent);
      const rep = scrubUnknown(parsed);
      totalRedactions = rep.totalRedactions;
      findings = rep.findings;
    } catch {
      const lines = rawContent.split(/\r?\n/);
      for (let idx = 0; idx < lines.length; idx++) {
        const rep = scrubTextWithReport(lines[idx], `L${idx + 1}`);
        totalRedactions += rep.totalRedactions;
        for (const f of rep.findings) {
          if (findings.length < 500) findings.push(f);
        }
      }
    }

    if (totalRedactions === 0) {
      io.stdout("Nenhum dado sensível (PII/segredo) detectado (0 ocorrências).");
      return 0;
    }

    // Print ONLY safe locations and categories — never print raw or scrubbed secret values (GAP-037)
    for (const f of findings.slice(0, 50)) {
      io.stdout(`  [${f.category}] localização=${f.location}`);
    }
    io.stdout(`Ocorrências detectadas pelo scrubber: ${totalRedactions}`);
    return flags["fail-on-pii"] ? 1 : 0;
  }

  if (cmd === "upload-sourcemaps") {
    const dirArg = positional[0];
    const service = typeof flags["service"] === "string" ? flags["service"].trim() : "";
    const releaseFlag = typeof flags["release"] === "string" ? flags["release"].trim() : undefined;
    const dryRun = Boolean(flags["dry-run"]);
    const apiUrl = (typeof flags["api-url"] === "string" ? flags["api-url"] : env.OBS_API_URL || "http://localhost:4001").replace(/\/+$/, "");
    const token = typeof flags["api-key"] === "string" ? flags["api-key"] : env.OBS_API_KEY || "";

    if (!dirArg || !service) {
      io.stderr("Erro: informe <diretorio> e --service <slug>.");
      return 2;
    }
    if (!dryRun && !token) {
      io.stderr("Erro: informe --api-key ou defina OBS_API_KEY.");
      return 2;
    }

    const fullDir = resolve(cwd, dirArg);
    if (!existsSync(fullDir) || !statSync(fullDir).isDirectory()) {
      io.stderr("Erro: diretório de build inválido.");
      return 2;
    }

    const gitMeta = resolveGitReleaseMetadata(cwd, releaseFlag);
    if (!gitMeta.commitSha) {
      io.stderr("Erro: não foi possível resolver commit SHA; informe --release.");
      return 2;
    }

    const mapFiles = collectMapFiles(fullDir);
    if (!mapFiles.length) {
      io.stdout("Nenhum arquivo .map encontrado.");
      return 0;
    }

    let failures = 0;
    for (const mapFile of mapFiles) {
      const relPath = relative(fullDir, mapFile).replace(/\\/g, "/");
      const rawBytes = readFileSync(mapFile);
      const gzBytes = gzipSync(rawBytes, { level: 6 });
      const sha256Hex = createHash("sha256").update(rawBytes).digest("hex");

      if (dryRun) {
        io.stdout(`${relPath} | raw=${rawBytes.length}B | gzip=${gzBytes.length}B | sha256=${sha256Hex.slice(0, 12)} | DRY-RUN`);
        continue;
      }

      try {
        const resp = await httpFetch(`${apiUrl}/api/v1/releases/sourcemaps`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Encoding": "gzip",
            "Content-Type": "application/json",
            "X-Obs-Service": service,
            "X-Obs-Release": gitMeta.commitSha,
            "X-Obs-Artifact-Path": relPath,
            "X-Obs-Artifact-Sha256": sha256Hex
          },
          body: new Uint8Array(gzBytes)
        });
        if (!resp.ok) {
          failures++;
          io.stderr(`${relPath} | ERRO HTTP ${resp.status}`);
        } else {
          io.stdout(`${relPath} | raw=${rawBytes.length}B | gzip=${gzBytes.length}B | OK`);
        }
      } catch (err) {
        failures++;
        io.stderr(`${relPath} | ERRO (${err instanceof Error ? err.message : "network"})`);
      }
    }
    return failures > 0 ? 1 : 0;
  }

  if (cmd === "deploy-marker") {
    const service = typeof flags["service"] === "string" ? flags["service"].trim() : "";
    const environment = typeof flags["env"] === "string" ? flags["env"].trim() : "production";
    const releaseFlag = typeof flags["release"] === "string" ? flags["release"].trim() : undefined;
    const repoFlag = typeof flags["repo-url"] === "string" ? flags["repo-url"].trim() : undefined;
    const dryRun = Boolean(flags["dry-run"]);
    const apiUrl = (typeof flags["api-url"] === "string" ? flags["api-url"] : env.OBS_API_URL || "http://localhost:4001").replace(/\/+$/, "");
    const token = typeof flags["api-key"] === "string" ? flags["api-key"] : env.OBS_API_KEY || "";

    if (!service) {
      io.stderr("Erro: informe --service <slug>.");
      return 2;
    }
    if (!dryRun && !token) {
      io.stderr("Erro: informe --api-key ou defina OBS_API_KEY.");
      return 2;
    }

    const meta = resolveGitReleaseMetadata(cwd, releaseFlag, repoFlag);
    if (!meta.commitSha) {
      io.stderr("Erro: não foi possível detectar commit SHA; informe --release.");
      return 2;
    }

    const payload = {
      service_name: service,
      environment,
      commit_sha: meta.commitSha,
      branch: meta.branch,
      author: meta.author,
      repo_url: meta.repoUrl,
      changed_files: meta.changedFiles,
      shallow_history: meta.shallowHistory,
      deployed_at: new Date().toISOString()
    };

    if (dryRun) {
      io.stdout(
        `DRY-RUN deploy-marker: ${service}@${meta.commitSha.slice(0, 10)} author="${meta.author}" repo="${meta.repoUrl}" files=${meta.changedFiles.length} shallow=${meta.shallowHistory}`
      );
      return 0;
    }

    try {
      const resp = await httpFetch(`${apiUrl}/api/v1/releases/deploy-marker`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
      if (!resp.ok) {
        io.stderr(`Falha ao registrar deploy marker: HTTP ${resp.status}`);
        return 1;
      }
      io.stdout(`Deploy marker registrado: ${service}@${meta.commitSha.slice(0, 10)} (${environment}, ${meta.changedFiles.length} arquivos)`);
      return 0;
    } catch (err) {
      io.stderr(`Falha ao registrar deploy marker: ${err instanceof Error ? err.message : "network"}`);
      return 1;
    }
  }

  io.stderr(`Comando desconhecido: ${cmd}`);
  return 2;
}

const isDirectExecution = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isDirectExecution) {
  const stdinChunks: Buffer[] = [];
  const readStdinIfPiped = async (): Promise<string> => {
    if (process.stdin.isTTY) return "";
    for await (const chunk of process.stdin) {
      stdinChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    return Buffer.concat(stdinChunks).toString("utf8");
  };

  readStdinIfPiped()
    .then((stdin) =>
      runObsCli(process.argv.slice(2), {
        stdin,
        stdout: (line) => console.log(line),
        stderr: (line) => console.error(line)
      })
    )
    .then((code) => process.exit(code))
    .catch(() => process.exit(1));
}
