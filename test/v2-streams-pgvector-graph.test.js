import "dotenv/config";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";

process.env.API_SECRET_TOKEN ||= "synthetic-operator-token-for-v2-tests-123456";
process.env.FACTORY_DEMO_MODE ||= "true";
process.env.LOG_LEVEL ||= "silent";

test("V2-1: Redis Streams XAUTOCLAIM recovery, idempotent dedup, DLQ after max retries, and Sentry envelope scrubbing", async () => {
  const { consumeIngestBatch, publishIngestEvent } = await import("../dist/services/redis-streams.js");
  const { parseSentryEnvelopeText } = await import("../dist/services/sentry-ingest.js");
  const { app } = await import("../dist/app.js");

  const tenantId = "00000000-0000-4000-a000-000000000001";
  const calls = [];
  const acked = [];
  const dlq = [];
  const seenDedup = new Set();

  const mockDriver = {
    isReady: () => true,
    async command(args) {
      calls.push(args);
      const cmd = args[0];
      if (cmd === "XGROUP") return "OK";
      if (cmd === "XADD") return "1700000000001-0";
      if (cmd === "XAUTOCLAIM") {
        return [
          "0-0",
          [
            [
              "1700000000000-0",
              [
                "tenant_id", tenantId,
                "signal_type", "logs",
                "event_id", "orphan-crash-1",
                "received_at", "2027-01-01T00:00:00.000Z",
                "payload", JSON.stringify({ msg: "recovered from crash" })
              ]
            ],
            [
              "1700000000002-0",
              [
                "tenant_id", tenantId,
                "signal_type", "logs",
                "event_id", "poison-msg-1",
                "received_at", "2027-01-01T00:00:00.000Z",
                "payload", JSON.stringify({ msg: "email=leak@corp.com.br" })
              ]
            ]
          ],
          []
        ];
      }
      if (cmd === "XREADGROUP") {
        return [
          [
            args[args.length - 2],
            [
              [
                "1700000000003-0",
                [
                  "tenant_id", tenantId,
                  "signal_type", "logs",
                  "event_id", "orphan-crash-1", // duplicate of reclaimed message!
                  "received_at", "2027-01-01T00:00:00.000Z",
                  "payload", JSON.stringify({ msg: "duplicate replay" })
                ]
              ]
            ]
          ]
        ];
      }
      if (cmd === "XPENDING") {
        return [[args[3], "worker-a", 35000, 3]]; // 3rd delivery -> triggers DLQ
      }
      if (cmd === "XACK") {
        acked.push(args[3]);
        return 1;
      }
      return "OK";
    }
  };

  const pub = await publishIngestEvent({
    signalType: "logs",
    tenantId,
    eventId: "ev-1",
    scrubbedPayload: { ok: true },
    driver: mockDriver
  });
  assert.equal(pub.queued, true);
  assert.equal(pub.streamId, "1700000000001-0");

  const handled = [];
  const res = await consumeIngestBatch({
    signalType: "logs",
    groupName: "ars-workers",
    consumerName: "w1",
    maxRetries: 3,
    driver: mockDriver,
    dedupFn: async (msg) => {
      if (seenDedup.has(msg.eventId)) return { isDuplicate: true };
      seenDedup.add(msg.eventId);
      return { isDuplicate: false };
    },
    handler: async (msg) => {
      if (msg.eventId === "poison-msg-1") throw new Error("permanent failure");
      handled.push(msg.eventId);
    },
    dlqFn: async (msg, attempts, reason) => {
      dlq.push({ eventId: msg.eventId, attempts, reason });
    }
  });

  assert.equal(res.claimed, 2);
  assert.equal(res.read, 1);
  assert.equal(res.deduplicated, 1);
  assert.equal(res.deadLettered, 1);
  assert.deepEqual(handled, ["orphan-crash-1"]);
  assert.deepEqual(dlq, [{ eventId: "poison-msg-1", attempts: 3, reason: "permanent failure" }]);
  assert.equal(acked.length, 3);

  // Sentry envelope multi-line parser + HTTP route with application/x-sentry-envelope
  const rawEnvelope = [
    JSON.stringify({ event_id: "sentry-abc-123", sent_at: "2027-01-01T00:00:00Z" }),
    JSON.stringify({ type: "event" }),
    JSON.stringify({ message: "Boom user=admin@empresa.com.br key=sk-proj-1234567890abcdefghijklmnopqrstuv" })
  ].join("\n");
  const parsedEnv = parseSentryEnvelopeText(rawEnvelope);
  assert.equal(parsedEnv.items.length, 1);

  const sentryResp = await app.request("/api/v1/observability/ingest/sentry/my-web-app/envelope/", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.API_SECRET_TOKEN}`,
      "Content-Type": "application/x-sentry-envelope"
    },
    body: rawEnvelope
  });
  assert.equal(sentryResp.status, 202);
  assert.equal(sentryResp.headers.get("X-Scope-OrgID"), tenantId);
  const sentryJson = await sentryResp.json();
  assert.equal(sentryJson.accepted, true);
  assert.ok(sentryJson.scrubbedPiiCount >= 2);
});

test("V2-2: pgvector typed tables enforce dimension lock, exact cosine similarity, and RRF hybrid fusion", async () => {
  const {
    assertValidVector,
    computeExactCosineSimilarity,
    computeReciprocalRankFusion,
    tableForVectorDim,
    VectorDimensionMismatchError
  } = await import("../dist/services/vector-store.js");

  assert.equal(tableForVectorDim(768), "rag_embeddings_768");
  assert.equal(tableForVectorDim(1536), "rag_embeddings_1536");
  assert.equal(tableForVectorDim(3072), "rag_embeddings_3072");
  assert.throws(() => assertValidVector([1, 2, 3], 768), VectorDimensionMismatchError);
  assert.throws(() => assertValidVector(Array(768).fill(Number.NaN), 768), VectorDimensionMismatchError);
  assert.throws(() => computeExactCosineSimilarity([1, 0], [1, 0, 0]), VectorDimensionMismatchError);

  assert.equal(Number(computeExactCosineSimilarity([1, 0, 0], [1, 0, 0]).toFixed(6)), 1);
  assert.equal(Number(computeExactCosineSimilarity([1, 0, 0], [0, 1, 0]).toFixed(6)), 0);

  const a = { id: 1, tag: "semantic-only" };
  const b = { id: 2, tag: "semantic-and-exact-42P01" };
  const c = { id: 3, tag: "exact-only" };
  const fused = computeReciprocalRankFusion(
    [{ item: a, score: 0.91 }, { item: b, score: 0.88 }],
    [{ item: b, score: 0.95 }, { item: c, score: 0.50 }],
    60
  );
  assert.equal(fused[0].item.id, 2, "Item matching both dense & lexical 42P01 must rank first via RRF");
});

test("V2-3: Neo4jBoltGraphStore enforces tenant_id Cypher isolation and falls back cleanly when unconfigured or down", async () => {
  const { Neo4jBoltGraphStore } = await import("../dist/services/graph/neo4j-graph-store.js");

  const unconfigured = new Neo4jBoltGraphStore({ httpUrl: "" });
  const fbRes = await unconfigured.getBlastRadius({
    tenantId: "00000000-0000-4000-a000-000000000001",
    canonicalKey: "sys:contdigital"
  });
  assert.equal(fbRes.backend, "postgres");
  assert.equal(fbRes.fallbackUsed, true);

  let capturedStatement = "";
  let capturedParams = null;
  const mockNeo4j = new Neo4jBoltGraphStore({
    httpUrl: "https://neo4j-enterprise.example.internal",
    database: "tenant_a_db",
    username: "reader",
    password: "secret",
    fetchFn: async (_url, init) => {
      const body = JSON.parse(String(init?.body || "{}"));
      capturedStatement = body.statement;
      capturedParams = body.parameters;
      return new Response(
        JSON.stringify({
          data: {
            fields: ["node_id", "canonical_key", "node_type", "system_slug", "label", "depth", "edge_type", "path_keys"],
            values: [["n1", "sys:billing", "system", "billing", "Billing API", 1, "DEPENDS_ON", ["sys:db", "sys:billing"]]]
          }
        }),
        { status: 200 }
      );
    }
  });
  const okRes = await mockNeo4j.getBlastRadius({
    tenantId: "00000000-0000-4000-a000-000000000001",
    canonicalKey: "sys:db",
    maxHops: 3,
    asOfIso: "2027-01-01T00:00:00.000Z"
  });
  assert.equal(okRes.backend, "neo4j");
  assert.equal(okRes.fallbackUsed, false);
  assert.equal(okRes.nodes.length, 1);
  assert.ok(capturedStatement.includes("tenant_id: $tenantId"));
  assert.ok(capturedStatement.includes("valid_from <= $asOfIso"));
  assert.equal(capturedParams.tenantId, "00000000-0000-4000-a000-000000000001");
});

test("V2 (PG): Migrations 038..040 yield 0 unindexed FKs, FORCE RLS isolation, and exact bitemporal WITH RECURSIVE traversal", {
  skip: !process.env.TEST_DATABASE_URL,
  timeout: 30000
}, async () => {
  const schema = "factory_v2_" + randomUUID().replaceAll("-", "");
  const rlsRole = "v2_rls_" + randomUUID().replaceAll("-", "").slice(0, 8);
  const rlsPass = "v2_pw_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
  await admin.connect();

  const adminUrl = new URL(process.env.TEST_DATABASE_URL);
  adminUrl.searchParams.set("options", `-c search_path=${schema}`);
  const rlsUrl = new URL(process.env.TEST_DATABASE_URL);
  rlsUrl.username = rlsRole;
  rlsUrl.password = rlsPass;
  rlsUrl.searchParams.set("options", `-c search_path=${schema}`);

  const tenantA = "00000000-0000-4000-a000-000000000001";
  const tenantB = "00000000-0000-4000-a000-000000000902";

  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    execFileSync(process.execPath, ["dist/db/migrate.js"], {
      env: { ...process.env, DATABASE_URL: adminUrl.toString(), MIGRATION_DATABASE_URL: adminUrl.toString() },
      timeout: 25000
    });

    // 1. Assert ZERO unindexed FKs across entire schema (including fixed system_dependencies!)
    const unidxRes = await admin.query(
      `SELECT rel.relname, con.conname
       FROM pg_constraint con
       JOIN pg_class rel ON rel.oid = con.conrelid
       JOIN pg_namespace n ON n.oid = con.connamespace
       WHERE con.contype = 'f' AND n.nspname = $1
         AND NOT EXISTS (
           SELECT 1 FROM pg_index i
           WHERE i.indrelid = con.conrelid
             AND (i.indkey::int2[])[0:array_length(con.conkey,1)-1] = con.conkey
         )`,
      [schema]
    );
    assert.deepEqual(unidxRes.rows, [], `Found unindexed FKs: ${JSON.stringify(unidxRes.rows)}`);

    // 2. Verify FORCE RLS enabled on all V2 tables
    const v2Tables = [
      "ingest_dedup_events",
      "ingest_dlq_events",
      "rag_embedding_models",
      "rag_embeddings_768",
      "rag_embeddings_1536",
      "rag_embeddings_3072",
      "graph_nodes",
      "graph_edges",
      "graph_outbox_events"
    ];
    const rlsCheck = await admin.query(
      `SELECT relname, relrowsecurity, relforcerowsecurity
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = $1 AND relname = ANY($2::text[])`,
      [schema, v2Tables]
    );
    assert.equal(rlsCheck.rows.length, v2Tables.length);
    for (const row of rlsCheck.rows) {
      assert.equal(row.relrowsecurity, true, `${row.relname} missing ENABLE RLS`);
      assert.equal(row.relforcerowsecurity, true, `${row.relname} missing FORCE RLS`);
    }

    // 3. Seed Tenant B + bitemporal cycle graph in Tenant A (`A->B` closed at T2, `A->C` opened at T2, `B->A` cycle!)
    await admin.query(`INSERT INTO ${schema}.tenants (id, slug, name, plan_tier, status) VALUES ($1::uuid, 'v2-beta', 'V2 Beta', 'enterprise', 'active')`, [tenantB]);
    await admin.query(`INSERT INTO ${schema}.systems (tenant_id, slug, name, name_en, category) VALUES ($1::uuid, 'contdigital', 'Beta Cont', 'Beta Cont', 'platform')`, [tenantB]);

    const idA = randomUUID();
    const idB = randomUUID();
    const idC = randomUUID();
    const idBeta = randomUUID();
    await admin.query(
      `INSERT INTO ${schema}.graph_nodes (id, tenant_id, system_slug, node_type, canonical_key, label) VALUES
         ($1::uuid, $5::uuid, 'contdigital', 'system', 'sys:a', 'Service A'),
         ($2::uuid, $5::uuid, 'contdigital', 'database', 'db:b', 'DB Old B'),
         ($3::uuid, $5::uuid, 'contdigital', 'database', 'db:c', 'DB New C'),
         ($4::uuid, $6::uuid, 'contdigital', 'database', 'db:secret-b', 'Tenant B Secret DB')`,
      [idA, idB, idC, idBeta, tenantA, tenantB]
    );
    await admin.query(
      `INSERT INTO ${schema}.graph_edges (id, tenant_id, source_id, target_id, edge_type, confidence, valid_from, valid_to) VALUES
         ($1::uuid, $4::uuid, $5::uuid, $6::uuid, 'DEPENDS_ON', 0.95, '2026-12-01T00:00:00Z', '2026-12-15T00:00:00Z'),
         ($2::uuid, $4::uuid, $6::uuid, $5::uuid, 'CALLS', 0.80, '2026-12-01T00:00:00Z', '2026-12-15T00:00:00Z'),
         ($3::uuid, $4::uuid, $5::uuid, $7::uuid, 'DEPENDS_ON', 0.99, '2026-12-15T00:00:00Z', NULL)`,
      [randomUUID(), randomUUID(), randomUUID(), tenantA, idA, idB, idC]
    );

    // 4. Validate under NOBYPASSRLS role with exact bitemporal point-in-time queries
    await admin.query(`CREATE ROLE ${rlsRole} LOGIN PASSWORD '${rlsPass}' NOSUPERUSER NOBYPASSRLS NOCREATEDB`);
    await admin.query(`GRANT USAGE ON SCHEMA ${schema} TO ${rlsRole}`);
    await admin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${schema} TO ${rlsRole}`);
    await admin.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${schema} TO ${rlsRole}`);
    await admin.query(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ${schema} TO ${rlsRole}`);

    const rlsPool = new pg.Pool({ connectionString: rlsUrl.toString(), max: 1 });
    try {
      const c = await rlsPool.connect();
      try {
        // Fail-closed returns 0 nodes
        await c.query("BEGIN");
        await c.query("SELECT set_config('app.enforce_rls', 'on', true), set_config('app.current_tenant_id', 'NONE', true), set_config('app.system_scopes', '', true)");
        assert.equal((await c.query("SELECT count(*)::int AS c FROM graph_nodes")).rows[0].c, 0);
        await c.query("COMMIT");

        // As-of 2026-12-10: Service A depended on db:b (and cycle terminates safely!)
        await c.query("BEGIN");
        await c.query("SELECT set_config('app.enforce_rls', 'on', true), set_config('app.current_tenant_id', $1, true), set_config('app.system_scopes', '*', true)", [tenantA]);
        const asOfOld = await c.query(
          `WITH RECURSIVE walk AS (
             SELECT n.id, n.canonical_key, 0 AS depth, ARRAY[n.id] AS path_ids
             FROM graph_nodes n WHERE n.tenant_id = $1::uuid AND n.canonical_key = 'sys:a'
             UNION ALL
             SELECT nxt.id, nxt.canonical_key, w.depth + 1, w.path_ids || nxt.id
             FROM walk w
             JOIN graph_edges e ON e.tenant_id = $1::uuid AND e.source_id = w.id
               AND e.valid_from <= $2::timestamptz AND (e.valid_to IS NULL OR e.valid_to > $2::timestamptz)
             JOIN graph_nodes nxt ON nxt.tenant_id = $1::uuid AND nxt.id = e.target_id
             WHERE w.depth < 5 AND NOT (nxt.id = ANY(w.path_ids))
           )
           SELECT canonical_key FROM walk ORDER BY depth ASC`,
          [tenantA, "2026-12-10T12:00:00Z"]
        );
        assert.deepEqual(asOfOld.rows.map((r) => r.canonical_key), ["sys:a", "db:b"]);

        // As-of 2026-12-20: Service A depends on db:c (never db:b, never Tenant B!)
        const asOfNew = await c.query(
          `WITH RECURSIVE walk AS (
             SELECT n.id, n.canonical_key, 0 AS depth, ARRAY[n.id] AS path_ids
             FROM graph_nodes n WHERE n.tenant_id = $1::uuid AND n.canonical_key = 'sys:a'
             UNION ALL
             SELECT nxt.id, nxt.canonical_key, w.depth + 1, w.path_ids || nxt.id
             FROM walk w
             JOIN graph_edges e ON e.tenant_id = $1::uuid AND e.source_id = w.id
               AND e.valid_from <= $2::timestamptz AND (e.valid_to IS NULL OR e.valid_to > $2::timestamptz)
             JOIN graph_nodes nxt ON nxt.tenant_id = $1::uuid AND nxt.id = e.target_id
             WHERE w.depth < 5 AND NOT (nxt.id = ANY(w.path_ids))
           )
           SELECT canonical_key FROM walk ORDER BY depth ASC`,
          [tenantA, "2026-12-20T12:00:00Z"]
        );
        assert.deepEqual(asOfNew.rows.map((r) => r.canonical_key), ["sys:a", "db:c"]);
        assert.equal((await c.query("SELECT count(*)::int AS c FROM graph_nodes WHERE canonical_key = 'db:secret-b'")).rows[0].c, 0);
        await c.query("COMMIT");
      } finally {
        c.release();
      }
    } finally {
      await rlsPool.end();
      await admin.query(`REVOKE ALL ON ALL TABLES IN SCHEMA ${schema} FROM ${rlsRole}`);
      await admin.query(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA ${schema} FROM ${rlsRole}`);
      await admin.query(`REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ${schema} FROM ${rlsRole}`);
      await admin.query(`REVOKE USAGE ON SCHEMA ${schema} FROM ${rlsRole}`);
      await admin.query(`DROP ROLE IF EXISTS ${rlsRole}`);
    }
  } finally {
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  }
});
