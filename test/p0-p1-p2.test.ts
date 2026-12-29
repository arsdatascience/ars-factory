import test from "node:test";
import assert from "node:assert/strict";
import { assertValidIncidentTransition } from "../dist/services/p0-governance.js";
import { isAllowedSyntheticUrl } from "../dist/services/p2-observability.js";
import { evaluatePortAnomaly } from "../dist/services/anomaly-triage.js";
import { renderReportBuffer } from "../dist/services/report-generator.js";
import { isSafeExternalWebhookUrl, resolveOmnichannelRequest } from "../dist/services/omnichannel-finops.js";
import { renderPublicStatusPageHtml } from "../dist/views/status-page.js";

test("P0 incident state machine enforces valid lifecycle transitions", () => {
  assert.doesNotThrow(() => assertValidIncidentTransition("open", "acknowledged"));
  assert.doesNotThrow(() => assertValidIncidentTransition("open", "mitigated"));
  assert.doesNotThrow(() => assertValidIncidentTransition("acknowledged", "resolved"));
  assert.doesNotThrow(() => assertValidIncidentTransition("resolved", "open"));

  assert.throws(() => assertValidIncidentTransition("open", "open"), /Invalid incident state transition/);
  assert.throws(() => assertValidIncidentTransition("resolved", "mitigated"), /Invalid incident state transition/);
  assert.throws(() => assertValidIncidentTransition("acknowledged", "open"), /Invalid incident state transition/);
});

test("P2 synthetic URL validator enforces strict SSRF allowlist", () => {
  assert.equal(isAllowedSyntheticUrl("https://insight.arsdatascience.com.br"), true);
  assert.equal(isAllowedSyntheticUrl("https://factory.arsdatascience.com/health"), true);
  assert.equal(isAllowedSyntheticUrl("http://127.0.0.1:4001/health"), true);

  assert.equal(isAllowedSyntheticUrl("http://169.254.169.254/latest/meta-data/"), false);
  assert.equal(isAllowedSyntheticUrl("https://evil.example.com"), false);
  assert.equal(isAllowedSyntheticUrl("file:///etc/passwd"), false);
});

test("Anomaly auto-triage classifies closed, loopback, and exposed ports accurately", () => {
  const closed = evaluatePortAnomaly("tcp/8765 aberta por falco", {
    at: Date.now(),
    listening: [{ proto: "tcp", port: 2247, addr: "0.0.0.0", loopbackOnly: false }],
    ufwAllowedAnywhere: []
  });
  assert.equal(closed?.status, "auto_corrected");

  const loopback = evaluatePortAnomaly("tcp/8765 aberta por falco", {
    at: Date.now(),
    listening: [{ proto: "tcp", port: 8765, addr: "127.0.0.1", loopbackOnly: true }],
    ufwAllowedAnywhere: []
  });
  assert.equal(loopback?.status, "false_positive");

  const fwBlocked = evaluatePortAnomaly("tcp/8765 aberta por falco", {
    at: Date.now(),
    listening: [{ proto: "tcp", port: 8765, addr: "0.0.0.0", loopbackOnly: false }],
    ufwAllowedAnywhere: ["udp/51820"]
  });
  assert.equal(fwBlocked?.status, "false_positive");
});

test("Report generator produces valid CSV, XLSX, and PDF buffers", async () => {
  const sample = [{ key: "slos" as const, title: "SLOs", headers: ["Sistema", "SLI"], rows: [["ars-factory", "100%"]] }];
  const csv = await renderReportBuffer("csv", sample);
  assert.equal(csv.ext, "csv");
  assert.ok(csv.buffer.toString("utf8").includes("ars-factory"));

  const xlsx = await renderReportBuffer("xlsx", sample);
  assert.equal(xlsx.ext, "xlsx");
  assert.equal(xlsx.buffer.subarray(0, 2).toString("utf8"), "PK");

  const pdf = await renderReportBuffer("pdf", sample);
  assert.equal(pdf.ext, "pdf");
  assert.equal(pdf.buffer.subarray(0, 4).toString("utf8"), "%PDF");
});

test("Omnichannel webhook SSRF guard blocks private/loopback/http targets", () => {
  assert.equal(isSafeExternalWebhookUrl("https://hooks.slack.com/services/T0/B0/X"), true);
  assert.equal(isSafeExternalWebhookUrl("https://discord.com/api/webhooks/123/abc"), true);
  assert.equal(isSafeExternalWebhookUrl("https://127.0.0.1/hook"), false);
  assert.equal(isSafeExternalWebhookUrl("https://169.254.169.254/latest/meta-data"), false);
  assert.equal(isSafeExternalWebhookUrl("https://10.0.0.5/internal"), false);
  assert.equal(isSafeExternalWebhookUrl("http://hooks.slack.com/insecure"), false);
});

test("Public status page escapes untrusted content and uses CSP nonce", () => {
  const html = renderPublicStatusPageHtml(
    {
      generatedAt: "2026-12-29T12:00:00Z",
      overallStatus: "operational",
      systems: [{ slug: "ars-factory", name: "<script>alert(1)</script>", sliPercent: 99.9, status: "healthy" }],
      activeIncidents: []
    },
    "test-nonce-123"
  );
  assert.ok(html.includes('nonce="test-nonce-123"'));
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
});

test("Omnichannel Telegram resolver formats Bot API payload and escapes HTML", () => {
  const reqFromUrl = resolveOmnichannelRequest(
    "telegram",
    "https://api.telegram.org/bot123:ABC/sendMessage?chat_id=-1005715877407",
    "",
    { eventCategory: "incident_sev1", title: "OOM <crit>", message: "Container & host" }
  );
  assert.ok(reqFromUrl);
  assert.equal(reqFromUrl.url, "https://api.telegram.org/bot123:ABC/sendMessage");
  assert.equal(reqFromUrl.body.chat_id, "-1005715877407");
  assert.equal(reqFromUrl.body.parse_mode, "HTML");
  assert.ok(String(reqFromUrl.body.text).includes("OOM &lt;crit&gt;"));
  assert.ok(String(reqFromUrl.body.text).includes("Container &amp; host"));

  const reqFromChatId = resolveOmnichannelRequest(
    "telegram",
    "-1005715877407",
    "999:XYZ",
    { eventCategory: "slo_burn", title: "Burn", message: "Test" }
  );
  assert.ok(reqFromChatId);
  assert.equal(reqFromChatId.url, "https://api.telegram.org/bot999:XYZ/sendMessage");
  assert.equal(reqFromChatId.body.chat_id, "-1005715877407");
});
