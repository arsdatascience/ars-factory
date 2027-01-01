import assert from "node:assert/strict";
import test from "node:test";

process.env.API_SECRET_TOKEN ||= "synthetic-operator-token-for-saas-4-tests-123456";
process.env.FACTORY_DEMO_MODE ||= "true";
process.env.LOG_LEVEL ||= "silent";

test("SaaS-4: HMAC-SHA256 command signatures, outbound script & installer, and edge_agent scope boundaries", async () => {
  const {
    buildEdgeAgentInstallCommand,
    renderOutboundEdgeAgentScript,
    signEdgeCommand,
    verifyEdgeCommandSignature
  } = await import("../dist/services/edge-agents.js");
  const { apiKeyScopeAllowsRequest } = await import("../dist/services/api-keys.js");
  const { app } = await import("../dist/app.js");

  const payload = {
    commandId: "11111111-1111-4111-8111-111111111111",
    tenantId: "00000000-0000-4000-a000-000000000001",
    agentId: "22222222-2222-4222-8222-222222222222",
    commandType: "container_inspect",
    targetContainer: "payments-api",
    expiresAtIso: "2027-01-01T00:01:00.000Z"
  };

  const sig = signEdgeCommand(payload);
  assert.match(sig, /^[0-9a-f]{64}$/);
  assert.equal(verifyEdgeCommandSignature(payload, sig), true);
  assert.equal(verifyEdgeCommandSignature({ ...payload, targetContainer: "evil-container" }, sig), false);

  const installCmd = buildEdgeAgentInstallCommand({ baseUrl: "https://ars-observabilidade360.arsdatascience.com" });
  assert.ok(installCmd.includes("docker run -d --name ars-edge-agent"));
  assert.ok(installCmd.includes("/api/v1/edge/agent.mjs"));

  const script = renderOutboundEdgeAgentScript();
  assert.ok(script.includes("/api/v1/edge/heartbeat"));
  assert.ok(script.includes("/api/v1/edge/commands/"));
  assert.equal(/API_SECRET_TOKEN/.test(script), false);

  // Scoped `ingest:edge_agent` permits heartbeat/poll/result and blocks admin routes
  const edgeScopes = new Set(["ingest:edge_agent"]);
  assert.equal(apiKeyScopeAllowsRequest(edgeScopes, "POST", "/api/v1/edge/heartbeat"), true);
  assert.equal(apiKeyScopeAllowsRequest(edgeScopes, "GET", "/api/v1/edge/commands/poll"), true);
  assert.equal(apiKeyScopeAllowsRequest(edgeScopes, "POST", `/api/v1/edge/commands/${payload.commandId}/result`), true);
  assert.equal(apiKeyScopeAllowsRequest(edgeScopes, "GET", "/api/v1/edge/agents"), false);
  assert.equal(apiKeyScopeAllowsRequest(edgeScopes, "POST", "/api/v1/saas/b2b/tenants"), false);

  // Public download of zero-secret agent script returns 200 JS
  const mjsRes = await app.request("/api/v1/edge/agent.mjs");
  assert.equal(mjsRes.status, 200);
  const mjsText = await mjsRes.text();
  assert.ok(mjsText.includes("ARS_EDGE_API_KEY"));

  // Authenticated SaaS panel renders SaaS-4 Edge Agents UI
  const dashRes = await app.request("/visoes/saas-multitenant", {
    headers: { Authorization: `Bearer ${process.env.API_SECRET_TOKEN}` }
  });
  assert.equal(dashRes.status, 200);
  const html = await dashRes.text();
  assert.ok(html.includes('id="saas-edge-install-cmd"'));
  assert.ok(html.includes('id="form-saas-edge-command"'));
  assert.equal(/\sstyle="/i.test(html), false);
});
