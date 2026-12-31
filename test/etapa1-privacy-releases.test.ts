import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { scrubText, scrubUnknown, stripUrlCredentials } from "../dist/services/privacy-scrubber.js";
import {
  parseAndSymbolicateStack,
  resolveSourceMapPosition,
  validateAndUnpackSourceMap,
  type SourceMapV3
} from "../dist/services/release-symbolicator.js";
import { resolveGitReleaseMetadata, runObsCli } from "../dist/cli/ars-obs-cli.js";

test("Etapa 1: Privacy scrubber redacts nested PII/secrets and never leaks values in findings", () => {
  const syntheticMarker = "sk-proj-SYNTHETIC_SECRET_42_ABCDEFGHIJKLMN";
  const jwtMarker = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyXzQyIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
  const payload = {
    nested: [
      {
        password: "SuperSecretPassword!99",
        log: `Auth header Bearer ${jwtMarker} and key ${syntheticMarker} for user joao.silva@empresa.com.br CPF 111.222.333-44`
      }
    ],
    dbUrl: "postgresql://admin:MyDbSecret77@db.internal:5432/prod"
  };

  const res = scrubUnknown(payload);
  assert.ok(res.totalRedactions >= 6);
  const serializedOut = JSON.stringify(res.value);
  const serializedFindings = JSON.stringify(res.findings);

  for (const forbidden of [
    "SuperSecretPassword!99",
    syntheticMarker,
    jwtMarker,
    "joao.silva@empresa.com.br",
    "111.222.333-44",
    "MyDbSecret77"
  ]) {
    assert.ok(!serializedOut.includes(forbidden), `Leaked ${forbidden} in scrubbed output`);
    assert.ok(!serializedFindings.includes(forbidden), `Leaked ${forbidden} in findings report`);
  }

  assert.equal(stripUrlCredentials("https://oauth2:ghp_secretToken123456789012345678@github.com/org/repo.git"), "https://github.com/org/repo.git");
  assert.ok(scrubText("Token 987654321:AAH_telegram_secret_bot_token_1234567890").includes("[REDACTED:API_KEY]"));
});

test("Etapa 1: ars-obs-cli test-scrub enforces --fail-on-pii with zero secret leakage in stdout/stderr", async () => {
  const secretValue = "ghp_SYNTHETIC42TOKEN9876543210ABCDEF";
  for (const sample of [`{"a":[{"secret":"${secretValue}"}]}`, `error line with ${secretValue}`, `["${secretValue}"]`]) {
    const out: string[] = [];
    const err: string[] = [];
    const code = await runObsCli(["test-scrub", "--fail-on-pii"], {
      stdin: sample,
      stdout: (l) => out.push(l),
      stderr: (l) => err.push(l)
    });
    assert.equal(code, 1);
    const combined = out.join("\n") + "\n" + err.join("\n");
    assert.ok(combined.includes("Ocorrências detectadas"));
    assert.ok(!combined.includes(secretValue), "CLI leaked secret value to stdout/stderr");
  }

  const cleanOut: string[] = [];
  const cleanCode = await runObsCli(["test-scrub", "--fail-on-pii"], {
    stdin: "status=ok latency_ms=14",
    stdout: (l) => cleanOut.push(l),
    stderr: () => undefined
  });
  assert.equal(cleanCode, 0);
});

test("Etapa 1: ars-obs-cli upload-sourcemaps --dry-run works offline without API key or HTTP calls", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "obs-cli-map-"));
  try {
    const validMap: SourceMapV3 = {
      version: 3,
      file: "app.min.js",
      sources: ["src/checkout.ts"],
      names: ["submitOrder"],
      mappings: "AAAA,SAASA,YAAY"
    };
    writeFileSync(join(tmp, "app.min.js.map"), JSON.stringify(validMap), "utf8");

    let fetchCalled = false;
    const out: string[] = [];
    const err: string[] = [];
    const code = await runObsCli(["upload-sourcemaps", tmp, "-s", "contdigital", "-r", "a30d37c", "--dry-run"], {
      env: { OBS_API_KEY: "" },
      fetchFn: (async () => {
        fetchCalled = true;
        throw new Error("Network must not be called in dry-run");
      }) as typeof fetch,
      stdout: (l) => out.push(l),
      stderr: (l) => err.push(l)
    });

    assert.equal(code, 0, err.join("\n"));
    assert.equal(fetchCalled, false);
    assert.ok(out.some((l) => l.includes("app.min.js.map") && l.includes("DRY-RUN")));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("Etapa 1: Git release metadata resolves annotated tag outside HEAD, correct author, and strips URL credentials", () => {
  const repoDir = mkdtempSync(join(tmpdir(), "obs-git-meta-"));
  try {
    const git = (...args: string[]) => execFileSync("git", args, { cwd: repoDir, stdio: "ignore" });
    git("init");
    git("remote", "add", "origin", "https://deployuser:glpat_SuperSecret999@github.com/arsdatascience/demo.git");

    writeFileSync(join(repoDir, "a.ts"), "export const a = 1;\n");
    git("add", "a.ts");
    execFileSync("git", ["-c", "user.name=Alice Release", "-c", "user.email=alice@example.com", "commit", "-m", "v1 release"], {
      cwd: repoDir,
      stdio: "ignore"
    });
    const firstSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoDir, encoding: "utf8" }).trim();
    execFileSync(
      "git",
      ["-c", "user.name=Tagger Bot", "-c", "user.email=bot@example.com", "tag", "-a", "v1.0.0", "-m", "Annotated v1.0.0"],
      { cwd: repoDir, stdio: "ignore" }
    );

    // Advance HEAD with a different author so v1.0.0 is outside HEAD
    writeFileSync(join(repoDir, "b.ts"), "export const b = 2;\n");
    git("add", "b.ts");
    execFileSync("git", ["-c", "user.name=Bob Later", "-c", "user.email=bob@example.com", "commit", "-m", "later commit"], {
      cwd: repoDir,
      stdio: "ignore"
    });

    const meta = resolveGitReleaseMetadata(repoDir, "v1.0.0");
    assert.equal(meta.commitSha, firstSha);
    assert.equal(meta.author, "Alice Release");
    assert.equal(meta.repoUrl, "https://github.com/arsdatascience/demo.git");
    assert.ok(!meta.repoUrl.includes("glpat_SuperSecret999"));
    assert.deepEqual(meta.changedFiles, ["a.ts"]);
  } finally {
    rmSync(repoDir, { recursive: true, force: true });
  }
});

test("Etapa 1: Source map validator blocks path traversal & SHA-256 tampering and VLQ symbolicator resolves original file/line", () => {
  // Generated line 1 col 0 -> source 0 ("src/payment.ts"), origLine 9 (10th line, 1-based=10), origCol 4 (1-based=5), name 0 ("chargeCard")
  // VLQ: genCol=0 ('A'), srcIdx=0 ('A'), origLine=9 (9<<1=18 -> 'S'), origCol=4 (4<<1=8 -> 'I'), nameIdx=0 ('A') => "AASIA"
  const sampleMap: SourceMapV3 = {
    version: 3,
    file: "chunks/main.js",
    sources: ["webpack:///src/payment.ts"],
    sourcesContent: [
      "line1\nline2\nline3\nline4\nline5\nline6\nline7\nline8\nline9\n  throw new Error('Gateway timeout');\nline11"
    ],
    names: ["chargeCard"],
    mappings: "AASIA"
  };

  const rawBuf = Buffer.from(JSON.stringify(sampleMap), "utf8");
  const gzBuf = gzipSync(rawBuf);
  const sha = createHash("sha256").update(rawBuf).digest("hex");

  // Valid GZIP unpack
  const unpacked = validateAndUnpackSourceMap({
    artifactPath: "chunks/main.js.map",
    expectedSha256Hex: sha,
    payloadBytes: gzBuf,
    isGzipped: true
  });
  assert.equal(unpacked.normalizedPath, "chunks/main.js.map");

  // Path traversal rejected
  assert.throws(() =>
    validateAndUnpackSourceMap({
      artifactPath: "../../etc/passwd.map",
      expectedSha256Hex: sha,
      payloadBytes: gzBuf,
      isGzipped: true
    })
  );

  // Tampered SHA-256 rejected
  assert.throws(() =>
    validateAndUnpackSourceMap({
      artifactPath: "chunks/main.js.map",
      expectedSha256Hex: "0".repeat(64),
      payloadBytes: gzBuf,
      isGzipped: true
    })
  );

  // Direct VLQ position lookup & full stack trace symbolication
  const pos = resolveSourceMapPosition(sampleMap, 1, 1);
  assert.ok(pos);
  assert.equal(pos.originalFile, "src/payment.ts");
  assert.equal(pos.originalLine, 10);
  assert.equal(pos.originalColumn, 5);
  assert.equal(pos.originalSymbol, "chargeCard");
  assert.equal(pos.sourceLinePreview, "throw new Error('Gateway timeout');");

  const stack = "Error: Gateway timeout\n    at o (https://contabilidade360.arsdatascience.com/chunks/main.js:1:3)";
  const frames = parseAndSymbolicateStack(stack, (hint) => (hint === "chunks/main.js.map" ? sampleMap : null));
  assert.equal(frames.length, 1);
  assert.equal(frames[0].symbolicated, true);
  assert.equal(frames[0].originalFile, "src/payment.ts");
  assert.equal(frames[0].originalLine, 10);
  assert.equal(frames[0].originalSymbol, "chargeCard");
});
