import test from "node:test";
import assert from "node:assert/strict";
import {
  archiveAndVerifyWindow,
  ColdArchiveAccessDeniedError,
  ColdArchiveIntegrityError,
  computeSortedIdsHash,
  InMemoryColdStorageBackend,
  readVerifiedColdArchiveRows,
  signR2S3Request
} from "../dist/services/cold-archiver.js";
import { renderDashboardHtml } from "../dist/ui.js";

test("Etapa 4: Cold archiver preserves exact counts & IDs, deduplicates events, blocks purge on corrupted R2 object, and blocks cross-system reads", async () => {
  const storage = new InMemoryColdStorageBackend();
  const nowMs = Date.parse("2026-12-31T20:00:00Z");

  const sourceRows = [
    { id: "1001", system_slug: "contdigital", timestampIso: "2026-12-30T01:00:00Z", payload: { sli: 100 } },
    { id: "1002", system_slug: "contdigital", timestampIso: "2026-12-30T02:00:00Z", payload: { sli: 99.9 } },
    // Duplicate ID 1002 must be deduplicated deterministically
    { id: "1002", system_slug: "contdigital", timestampIso: "2026-12-30T02:00:00Z", payload: { sli: 99.9 } },
    // Row belonging to System B (`sistema-insight`) must NEVER leak into System A's archive
    { id: "9999", system_slug: "sistema-insight", timestampIso: "2026-12-30T02:30:00Z", payload: { sli: 100 } }
  ];

  let purgedIds: string[] = [];
  const res = await archiveAndVerifyWindow({
    sourceTable: "slo_evaluations",
    systemSlug: "contdigital",
    windowStartIso: "2026-12-30T00:00:00Z",
    windowEndIso: "2026-12-31T00:00:00Z",
    rows: sourceRows,
    storage,
    nowMs,
    purgeVerifiedIds: async (ids) => {
      purgedIds = ids;
      return ids.length;
    }
  });

  // Exact counts & IDs preserved before and after transition
  assert.equal(res.manifest.rowCount, 2);
  assert.deepEqual(res.verifiedIds, ["1001", "1002"]);
  assert.deepEqual(purgedIds, ["1001", "1002"]);
  assert.equal(res.manifest.idListSha256, computeSortedIdsHash(["1001", "1002"]));
  assert.equal(res.manifest.status, "purged");

  // Authorized scope reads back identical records
  const readA = await readVerifiedColdArchiveRows({
    manifest: res.manifest,
    authorizedSystemScopes: ["contdigital"],
    storage
  });
  assert.equal(readA.length, 2);
  assert.deepEqual(
    readA.map((r) => r.id),
    ["1001", "1002"]
  );

  // E09: System B (`sistema-insight`) CANNOT read System A (`contdigital`) archived objects
  await assert.rejects(
    () =>
      readVerifiedColdArchiveRows({
        manifest: res.manifest,
        authorizedSystemScopes: ["sistema-insight"],
        storage
      }),
    ColdArchiveAccessDeniedError
  );

  // E09: Incomplete / corrupted archive MUST block purge (`purgeCalled` stays false!)
  let purgeCalledOnCorrupt = false;
  await assert.rejects(
    () =>
      archiveAndVerifyWindow({
        sourceTable: "synthetic_runs",
        systemSlug: "contdigital",
        windowStartIso: "2026-12-29T00:00:00Z",
        windowEndIso: "2026-12-30T00:00:00Z",
        rows: [{ id: "501", system_slug: "contdigital", timestampIso: "2026-12-29T05:00:00Z", payload: { ok: true } }],
        storage,
        nowMs,
        onBeforeVerifyHook: (objectKey) => {
          storage.corruptObjectForTest(objectKey, 4);
        },
        purgeVerifiedIds: async () => {
          purgeCalledOnCorrupt = true;
          return 1;
        }
      }),
    ColdArchiveIntegrityError
  );
  assert.equal(purgeCalledOnCorrupt, false);

  // AWS SigV4 signer produces valid deterministic R2 signature headers
  const sig = signR2S3Request({
    method: "PUT",
    endpointUrl: "https://acc123.r2.cloudflarestorage.com",
    bucket: "ars-cold-archive",
    objectKey: "cold-archive/contdigital/2026-12-30/test.ndjson.gz",
    accessKeyId: "AKIA_TEST_KEY",
    secretAccessKey: "SECRET_TEST_KEY",
    payloadSha256Hex: "a".repeat(64),
    now: new Date("2026-12-31T12:00:00Z")
  });
  assert.ok(sig.headers.Authorization.startsWith("AWS4-HMAC-SHA256 Credential=AKIA_TEST_KEY/20261231/auto/s3/aws4_request"));
});

test("Etapa 4: Modularized UI renders all sections, enforces CSP nonce, avoids inline styles/innerHTML, and wipes cache on logout", () => {
  const html = renderDashboardHtml("nonce-etapa4-xyz", false, { tab: "overview" });

  // Verify CSP nonce & key modularized sections/scripts are assembled intact
  assert.ok(html.includes('<script nonce="nonce-etapa4-xyz">'));
  for (const requiredToken of [
    'id="tab-overview"',
    'id="tab-p1-intel"',
    'id="p1-llm-budgets"',
    'id="p1-genai-drift"',
    'id="tab-omni-finops"',
    'id="tab-users-rbac"',
    "function renderOverview(",
    "function renderP1Intel(",
    "function renderDiskGuardChrome(",
    "function setTab(",
    "sessionStorage.clear()"
  ]) {
    assert.ok(html.includes(requiredToken), `Missing token in modularized dashboard HTML: ${requiredToken}`);
  }

  // Verify zero inline style="" attributes and zero innerHTML assignments
  assert.equal(/\sstyle="/i.test(html), false, "Inline style attribute detected in dashboard HTML");
  assert.equal(/\.innerHTML\s*=/i.test(html), false, "Unsafe innerHTML assignment detected in client scripts");
});
