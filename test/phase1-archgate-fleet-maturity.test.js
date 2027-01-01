import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import test from "node:test";

test("Phase 1: computeSystemMaturity360 weights pillars A-H and enforces release gate blockers", async () => {
  const { computeSystemMaturity360 } = await import("../dist/services/fleet-maturity.js");

  // Clean stateless system (edital-reader profile)
  const clean = computeSystemMaturity360({
    systemSlug: "edital-reader",
    archgatePillars: { A: 95, B: 90, C: 100, D: 100, E: 100, F: 100, G: 100 },
    archgateBlockers: 0,
    archgateWarnings: 2,
    pillarG: {
      systemSlug: "edital-reader",
      applicable: false,
      containerName: "",
      scoreG: 100,
      blockerCount: 0,
      warningCount: 0,
      findings: [],
      metrics: { stateless: true }
    },
    pillarH: {
      systemSlug: "edital-reader",
      scoreH: 94,
      blockerCount: 0,
      warningCount: 1,
      findings: [{ ruleId: "H6-WHITEBOX-OBS-AND-ORPHANS", severity: "WARNING", title: "No /metrics", detail: "probe only" }],
      metrics: { unhealthyCount: 0 }
    },
    doraTier: "Elite"
  });
  assert.ok(clean.maturityScore >= 90, `Expected >=90, got ${clean.maturityScore}`);
  assert.equal(clean.maturityGrade, "A+");
  assert.equal(clean.releaseGatePassed, true);
  assert.equal(clean.pillarScores.G, 100);
  assert.equal(clean.pillarScores.H, 94);

  // Critical blocker H3-PRIVILEGE-AND-SOCK must block release gate even when score >= 70
  const blockedByH3 = computeSystemMaturity360({
    systemSlug: "aios-ars-matraix",
    archgatePillars: { A: 100, B: 100, C: 100, D: 100, E: 100, F: 100, G: 100 },
    pillarG: {
      systemSlug: "aios-ars-matraix",
      applicable: true,
      containerName: "pg",
      scoreG: 100,
      blockerCount: 0,
      warningCount: 0,
      findings: [],
      metrics: {}
    },
    pillarH: {
      systemSlug: "aios-ars-matraix",
      scoreH: 75,
      blockerCount: 1,
      warningCount: 0,
      findings: [{ ruleId: "H3-PRIVILEGE-AND-SOCK", severity: "BLOCKER", title: "docker.sock mounted", detail: "aios-sandbox" }],
      metrics: { unhealthyCount: 0 }
    },
    doraTier: "Elite"
  });
  assert.ok(blockedByH3.maturityScore >= 70);
  assert.equal(blockedByH3.releaseGatePassed, false);
  assert.equal(blockedByH3.blockerCount, 1);

  // Critical blocker G3-DB-SECURITY-AND-RLS must also block release gate
  const blockedByG3 = computeSystemMaturity360({
    systemSlug: "tempo-agro",
    archgatePillars: { A: 100, B: 100, C: 100, D: 100, E: 100, F: 100, G: 100 },
    archgateFindings: [
      { ruleId: "B2-NETWORK-RESILIENCE", severity: "BLOCKER", title: "Missing timeout", detail: "fetch without AbortSignal" }
    ],
    pillarG: {
      systemSlug: "tempo-agro",
      applicable: true,
      containerName: "pg",
      scoreG: 75,
      blockerCount: 1,
      warningCount: 0,
      findings: [{ ruleId: "G3-DB-SECURITY-AND-RLS", severity: "BLOCKER", title: "Missing RLS", detail: "5 tables" }],
      metrics: {}
    },
    pillarH: {
      systemSlug: "tempo-agro",
      scoreH: 100,
      blockerCount: 0,
      warningCount: 0,
      findings: [],
      metrics: { unhealthyCount: 0 }
    },
    doraTier: "High"
  });
  assert.equal(blockedByG3.releaseGatePassed, false);
  assert.ok(blockedByG3.topFindings.some((f) => f.ruleId === "B2-NETWORK-RESILIENCE"));
  assert.ok(blockedByG3.topFindings.some((f) => f.ruleId === "G3-DB-SECURITY-AND-RLS"));
});

test("Phase 1: callArchGateMcpTool speaks JSON-RPC 2.0 with Bearer auth and parses MCP text payload", async () => {
  let receivedAuth = "";
  let receivedMethod = "";
  let receivedTool = "";
  const srv = http.createServer((req, res) => {
    receivedAuth = req.headers.authorization || "";
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => {
      const body = JSON.parse(raw);
      receivedMethod = body.method;
      receivedTool = body.params?.name;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        jsonrpc: "2.0",
        id: body.id,
        result: {
          content: [{ type: "text", text: JSON.stringify({ targets: [{ id: "sys-ars-factory", type: "git_remote" }] }) }]
        }
      }));
    });
  });

  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  try {
    const addr = srv.address();
    const { callArchGateMcpTool } = await import("../dist/services/fleet-maturity.js");
    const parsed = await callArchGateMcpTool("archgate_list_targets", {}, {
      mcpUrl: `http://127.0.0.1:${addr.port}/api/mcp`,
      apiKey: "aios_live_mock_test_key"
    });
    assert.equal(receivedAuth, "Bearer aios_live_mock_test_key");
    assert.equal(receivedMethod, "tools/call");
    assert.equal(receivedTool, "archgate_list_targets");
    assert.equal(parsed.targets[0].id, "sys-ars-factory");
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test("Phase 1: migration 043 enforces RLS, FORCE RLS, BIGSERIAL, and is registered in migrate.ts", () => {
  const sql = readFileSync("src/db/043-fleet-maturity-archgate.sql", "utf8");
  const migrate = readFileSync("src/db/migrate.ts", "utf8");
  assert.match(sql, /id\s+BIGSERIAL\s+PRIMARY\s+KEY/i);
  assert.match(sql, /ENABLE\s+ROW\s+LEVEL\s+SECURITY/i);
  assert.match(sql, /FORCE\s+ROW\s+LEVEL\s+SECURITY/i);
  assert.match(sql, /app_tenant_scope_allows\(tenant_id,\s*system_slug\)/i);
  assert.match(migrate, /043-fleet-maturity-archgate\.sql/);
});
