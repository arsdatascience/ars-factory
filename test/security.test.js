import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";

const token = "synthetic-operator-token-for-tests-123";
const metricsToken = "synthetic-metrics-token-for-tests-123";
Object.assign(process.env, { API_SECRET_TOKEN: token, METRICS_SECRET_TOKEN: metricsToken, DATABASE_URL: "", FACTORY_DEMO_MODE: "true", LOG_LEVEL: "silent" });
const { app } = await import("../dist/app.js");

test("operational endpoints require a valid credential", async () => {
  const routes = [
    ["/", "GET"], ["/metrics", "GET"], ["/api/v1/metrics", "GET"],
    ["/api/v1/monitoring/services", "GET"], ["/api/v1/tasks", "GET"],
    ["/api/v1/observability/overview", "GET"], ["/api/v1/observability/series", "GET"],
    ["/api/v1/observability/logs", "GET"], ["/api/v1/observability/systems", "GET"],
    ["/api/v1/observability/systems/tempo-agro", "GET"],
    ["/visoes/host-nvme", "GET"], ["/sistemas", "GET"], ["/sistemas/tempo-agro", "GET"],
    ["/api/v1/%74asks", "GET"], ["/api/v1/tasks", "POST"], ["/api/v1/tasks/example/cancel", "POST"],
    ["/api/v1/builds", "POST"], ["/api/v1/builds/example/artifact", "GET"]
  ];
  for (const [path, method] of routes) {
    assert.equal((await app.request(path, { method })).status, 401, path);
  }
  const invalid = await app.request("/api/v1/tasks", { headers: { Authorization: "Bearer wrong" } });
  assert.equal(invalid.status, 401);
  assert.equal((await app.request("/health")).status, 200);
  assert.equal((await app.request("/ready")).status, 503);
});

test("the collector credential only authenticates the Prometheus endpoint", async () => {
  const headers = { Authorization: "Bearer " + metricsToken };
  const metrics = await app.request("/metrics", { headers });
  assert.equal(metrics.status, 503);
  assert.equal((await metrics.json()).error, "Factory database unavailable");
  for (const route of ["/", "/api/v1/tasks", "/api/v1/metrics"]) {
    assert.equal((await app.request(route, { headers })).status, 401);
  }
});

test("mutation requests enforce JSON, size and schema limits", async () => {
  const request = (body, contentType = "application/json") => app.request("/api/v1/tasks", {
    method: "POST",
    body,
    headers: { Authorization: "Bearer " + token, "Content-Type": contentType }
  });
  assert.equal((await request("name=test", "text/plain")).status, 415);
  assert.equal((await request(JSON.stringify({ name: "x".repeat(65536) }))).status, 413);
  assert.equal((await request("{")).status, 400);
  assert.equal((await request(JSON.stringify({ name: "x".repeat(161) }))).status, 400);
  const badPage = await app.request("/api/v1/builds?limit=101", { headers: { Authorization: "Bearer " + token } });
  assert.equal(badPage.status, 400);
});

test("the authenticated dashboard writes task and build names as text", async () => {
  const auth = "Basic " + Buffer.from("operator:" + token).toString("base64");
  const response = await app.request("/", { headers: { Authorization: auth } });
  assert.equal(response.status, 200);
  const nonce = /script-src 'nonce-([^']+)'/.exec(response.headers.get("content-security-policy"))[1];
  const html = await response.text();
  const scripts = [...html.matchAll(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.at(-1)[1], nonce);
  const marker = '<img src=x onerror="alert(1)">';
  const nodes = new Map();
  function element() {
    return {
      children: [],
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      addEventListener() {},
      set innerHTML(value) { assert.fail("Unexpected HTML sink: " + value); }
    };
  }
  vm.runInNewContext(scripts.at(-1)[2], {
    setTimeout() {},
    document: {
      getElementById(id) {
        if (!nodes.has(id)) nodes.set(id, element());
        return nodes.get(id);
      },
      createElement: element
    },
    async fetch(path) {
      const kind = path.split("/").at(-1);
      const data = kind === "metrics" ? { tasks: {}, builds: {}, system: { memory: {} } }
        : { [kind]: [{ name: marker, status: "queued", id: "synthetic" }] };
      return { ok: true, json: async () => data };
    }
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(nodes.get("tasks-container").children[0].children[0].textContent, marker);
  assert.equal(nodes.get("builds-container").children[0].children[0].textContent, marker);
});

test("observability endpoints enforce strict parameter allowlists and expose full catalog", async () => {
  const headers = { Authorization: "Bearer " + token };
  const badSeries = await app.request("/api/v1/observability/series?metric=arbitrary_promql&range=1h", { headers });
  assert.equal(badSeries.status, 400);
  const badRange = await app.request("/api/v1/observability/series?metric=cpu&range=99d", { headers });
  assert.equal(badRange.status, 400);
  const badJob = await app.request("/api/v1/observability/logs?job=evil", { headers });
  assert.equal(badJob.status, 400);
  const badLimit = await app.request("/api/v1/observability/logs?limit=500", { headers });
  assert.equal(badLimit.status, 400);

  const catalogRes = await app.request("/api/v1/monitoring/services", { headers });
  assert.equal(catalogRes.status, 200);
  const catalog = await catalogRes.json();
  assert.equal(catalog.principal.length, 4);
  assert.ok(catalog.grafanaDashboards.length >= 18);
  assert.equal(catalog.coolifyNative.length, 4);

  const auth = "Basic " + Buffer.from("operator:" + token).toString("base64");
  const viewOk = await app.request("/visoes/host-nvme", { headers: { Authorization: auth } });
  assert.equal(viewOk.status, 200);
  assert.ok((await viewOk.text()).includes('data-initial-tab="host"'));

  for (const slug of [
    "tempo-agro",
    "legalpro-360",
    "contdigital",
    "sistema-insight",
    "aios-ars-matraix",
    "colibri-hub",
    "ars-factory",
    "cidade-do-agro",
    "nadia-project-manager",
    "gestao-de-marketing",
    "edital-reader",
    "coolify-core"
  ]) {
    const sysOk = await app.request("/sistemas/" + slug, { headers: { Authorization: auth } });
    assert.equal(sysOk.status, 200, "system route " + slug);
    assert.ok((await sysOk.text()).includes('data-initial-system="' + slug + '"'), "system attr " + slug);
  }

  assert.equal((await app.request("/visoes/nao-existe", { headers: { Authorization: auth } })).status, 404);
  assert.equal((await app.request("/sistemas/nao-existe", { headers: { Authorization: auth } })).status, 404);
  assert.equal((await app.request("/api/v1/observability/systems/nao-existe", { headers })).status, 404);

  for (const [slug, expectedTab] of [
    ["uptime-tracing", "uptime"],
    ["network-pqc", "network"],
    ["databases-storage", "storage"],
    ["hermes-alerts", "incidents"]
  ]) {
    const vRes = await app.request("/visoes/" + slug, { headers: { Authorization: auth } });
    assert.equal(vRes.status, 200, slug);
    assert.ok((await vRes.text()).includes('data-initial-tab="' + expectedTab + '"'));
  }
});

test("remediation and cybersecurity routes enforce auth, metrics isolation, schema allowlists, and brute-force lockout", async () => {
  const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  const metricsHeaders = { Authorization: "Bearer " + metricsToken };

  for (const [path, method] of [
    ["/api/v1/observability/kuma", "GET"],
    ["/api/v1/observability/tempo", "GET"],
    ["/api/v1/security/live", "GET"],
    ["/api/v1/security/actions", "POST"],
    ["/api/v1/ops/live", "GET"],
    ["/api/v1/ops/actions", "POST"],
    ["/api/v1/ops/disk-guard", "GET"],
    ["/api/v1/ops/disk-guard/config", "POST"],
    ["/api/v1/ops/disk-guard/execute", "POST"],
    ["/api/v1/ops/memory-guard", "GET"],
    ["/api/v1/ops/memory-guard/update", "POST"],
    ["/api/v1/ops/memory-guard/system-profile", "POST"],
    ["/api/v1/ops/memory-guard/swap-flush", "POST"],
    ["/api/v1/ops/audit", "GET"],
    ["/visoes/hermes-alerts", "GET"]
  ]) {
    assert.equal((await app.request(path, { method })).status, 401, "unauth " + path);
    assert.equal((await app.request(path, { method, headers: metricsHeaders })).status, 401, "metrics-token " + path);
  }

  // Selective disk guard schema & traversal guards
  for (const badDg of [
    { confirm: "CONFIRMAR", itemIds: [] },
    { confirm: "CONFIRMAR", itemIds: ["file:/var/log/../../etc/shadow"] },
    { confirm: "CONFIRMAR", itemIds: ["file:/etc/passwd"] },
    { confirm: "no", itemIds: ["policy:build_cache_24h"] }
  ]) {
    const r = await app.request("/api/v1/ops/disk-guard/execute", { method: "POST", headers, body: JSON.stringify(badDg) });
    assert.equal(r.status, 400);
  }
  const badCfg = await app.request("/api/v1/ops/disk-guard/config", {
    method: "POST",
    headers,
    body: JSON.stringify({ armed: true, warnPct: 90, critPct: 85 })
  });
  assert.equal(badCfg.status, 400);

  // Memory & Swap Guard strict allowlists, anti-OOM sanity bounds & confirmation checks
  const badSysQuery = await app.request("/api/v1/ops/memory-guard?system=../../etc", { headers });
  assert.equal(badSysQuery.status, 400);
  for (const badMem of [
    { container: "../../etc/passwd", memoryMb: 512, reservationMb: 256, swapTotalMb: 768, confirm: "CONFIRMAR" },
    { container: "ars-factory", memoryMb: 32, reservationMb: 16, swapTotalMb: 64, confirm: "CONFIRMAR" },
    { container: "ars-factory", memoryMb: 512, reservationMb: 600, swapTotalMb: 768, confirm: "CONFIRMAR" },
    { container: "ars-factory", memoryMb: 512, reservationMb: 256, swapTotalMb: 256, confirm: "CONFIRMAR" },
    { container: "ars-factory", memoryMb: 512, reservationMb: 256, swapTotalMb: 768, confirm: "no" }
  ]) {
    const r = await app.request("/api/v1/ops/memory-guard/update", { method: "POST", headers, body: JSON.stringify(badMem) });
    assert.equal(r.status, 400);
  }
  for (const badProf of [
    { systemSlug: "evil-unknown", mode: "cap_unlimited", dryRun: true },
    { systemSlug: "tempo-agro", mode: "recommended", dryRun: false },
    { systemSlug: "tempo-agro", mode: "rm_rf", dryRun: true }
  ]) {
    const r = await app.request("/api/v1/ops/memory-guard/system-profile", { method: "POST", headers, body: JSON.stringify(badProf) });
    assert.equal(r.status, 400);
  }
  for (const badFlush of [
    { confirm: "no", minReserveGb: 48 },
    { confirm: "CONFIRMAR", minReserveGb: 4 }
  ]) {
    const r = await app.request("/api/v1/ops/memory-guard/swap-flush", { method: "POST", headers, body: JSON.stringify(badFlush) });
    assert.equal(r.status, 400);
  }

  for (const badPayload of [
    { action: "crowdsec_ban", ip: "1.2.3.4; rm -rf /", duration: "4h" },
    { action: "sec_accept_baseline", confirm: "no" },
    { action: "shell_exec", cmd: "id" }
  ]) {
    const r = await app.request("/api/v1/security/actions", { method: "POST", headers, body: JSON.stringify(badPayload) });
    assert.equal(r.status, 400);
  }

  for (const badOps of [
    { action: "service_restart", service: "ssh;id", confirm: "CONFIRMAR" },
    { action: "container_logs", container: "../../etc/passwd" },
    { action: "docker_prune_safe" }
  ]) {
    const r = await app.request("/api/v1/ops/actions", { method: "POST", headers, body: JSON.stringify(badOps) });
    assert.equal(r.status, 400);
  }

  // Verify per-IP auth brute-force rate limit trips HTTP 429 cleanly
  const attackerHeader = { "X-Forwarded-For": "203.0.113.99" };
  let lockedOut = false;
  for (let i = 0; i < 45; i++) {
    const r = await app.request("/api/v1/tasks", { headers: { ...attackerHeader, Authorization: "Bearer bad-guess" } });
    if (r.status === 429) {
      lockedOut = true;
      break;
    }
  }
  assert.equal(lockedOut, true);
});

test("ArsvitA /login split-screen, signed HttpOnly cookie session, static fonts, and logout work securely", async () => {
  const loginPage = await app.request("/login");
  assert.equal(loginPage.status, 200);
  assert.equal(loginPage.headers.get("cache-control"), "no-store");
  const csp = loginPage.headers.get("content-security-policy") || "";
  assert.ok(csp.includes("font-src 'self' https://cdnjs.cloudflare.com"));
  const loginHtml = await loginPage.text();
  assert.ok(!/\sstyle\s*=/.test(loginHtml), "/login must not emit inline style attributes that violate style-src CSP");
  assert.ok(loginHtml.includes('name="username"') && loginHtml.includes('autocomplete="username"'));
  const loginScripts = [...loginHtml.matchAll(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/g)];
  assert.equal(loginScripts.length, 2);
  new vm.Script(loginScripts[1][2]);
  assert.ok(loginHtml.includes("bg-insight-navy"));
  assert.ok(loginHtml.includes("btn-palette-toggle"));
  assert.ok(loginHtml.includes("btn-lang-toggle"));
  assert.ok(loginHtml.includes("ars-ui-language"));
  assert.ok(loginHtml.includes("Sign in to 360° Dashboard"));
  assert.ok(loginHtml.includes("Ars Factory · 360° Dashboard"));
  assert.ok(loginHtml.includes("Operator Token"));
  assert.ok(loginHtml.includes("1 · Slate Blue"));
  assert.ok(loginHtml.includes("pt-BR"));

  // Browser HTML request without credentials returns HTTP 401 with login screen
  const unauthHtml = await app.request("/", { headers: { Accept: "text/html" } });
  assert.equal(unauthHtml.status, 401);
  assert.ok((await unauthHtml.text()).includes("Entrar no Painel 360°"));

  // Static self-hosted ArsvitA fonts & favicon
  assert.equal((await app.request("/favicon.svg")).status, 200);
  assert.equal((await app.request("/assets/fonts/inter-latin.woff2")).status, 200);
  assert.equal((await app.request("/assets/fonts/not-allowed.woff2")).status, 404);

  // Invalid login rejected with HTTP 401, valid token mints signed HttpOnly cookie
  const badLogin = await app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": "198.51.100.7" },
    body: JSON.stringify({ token: "wrong-token" })
  });
  assert.equal(badLogin.status, 401);

  const okLogin = await app.request("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-Proto": "https", "X-Forwarded-For": "198.51.100.7" },
    body: JSON.stringify({ token })
  });
  assert.equal(okLogin.status, 200);
  const setCookie = okLogin.headers.get("set-cookie") || "";
  assert.ok(setCookie.includes("ars_factory_session="));
  assert.ok(setCookie.includes("HttpOnly"));
  assert.ok(setCookie.includes("SameSite=Lax"));
  assert.ok(setCookie.includes("Secure"));
  const cookiePair = setCookie.split(";")[0];

  // Signed session cookie unlocks dashboard routes & APIs, including generic palette markup
  const dashRes = await app.request("/", { headers: { Cookie: cookiePair } });
  assert.equal(dashRes.status, 200);
  const dashHtml = await dashRes.text();
  const dashScripts = [...dashHtml.matchAll(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/g)];
  assert.equal(dashScripts.length, 2);
  new vm.Script(dashScripts[1][2]);
  assert.ok(dashHtml.includes("hydrateWorkspacePrefs"));
  assert.ok(dashHtml.includes("persistWorkspacePrefs"));
  assert.ok(dashHtml.includes("DB Blacklist"));
  assert.ok(dashHtml.includes("nextRefreshIntervalMs"));
  assert.ok(dashHtml.includes("visibilitychange"));
  assert.ok(dashHtml.includes("storage-db-sys-filter"));
  assert.ok(dashHtml.includes("storage-db-svc-filter"));
  assert.ok(dashHtml.includes("detectDbServiceKind"));
  assert.ok(dashHtml.includes("cb.systemName"));
  assert.ok(dashHtml.includes("workspace-sidebar"));
  assert.ok(dashHtml.includes("btn-palette-toggle"));
  assert.ok(dashHtml.includes("btn-lang-toggle"));
  assert.ok(dashHtml.includes("ars-ui-language"));
  assert.ok(dashHtml.includes("applyStaticI18n"));
  assert.ok(dashHtml.includes("360° Overview"));
  assert.ok(dashHtml.includes("SOC & Security"));
  assert.ok(dashHtml.includes("Armable Storage Guard"));
  for (const pid of ["slate-blue", "emerald-mineral", "warm-sand", "indigo-quartz", "high-contrast"]) {
    assert.ok(dashHtml.includes(pid), "missing generic palette " + pid);
  }
  assert.ok(dashHtml.includes("plat-grafana-grid"));
  assert.ok(dashHtml.includes("sys.containers"));
  assert.ok(dashHtml.includes("ov-services-count"));
  assert.ok(dashHtml.includes("ov-targets-count"));
  assert.ok(dashHtml.includes("ov-nh-count"));
  assert.ok(dashHtml.includes("max-h-[222px] overflow-y-auto"));
  assert.ok(!/\sstyle\s*=/.test(dashHtml), "dashboard HTML must not emit inline style attributes that violate style-src CSP");
  assert.ok(dashHtml.includes("parseCollectorStateEvents"));
  assert.ok(dashHtml.includes("renderSecurityEvents"));
  assert.ok(dashHtml.includes("collectorState"));
  assert.ok(dashHtml.includes("otel-collector:4318/v1/traces"));
  assert.ok(dashHtml.includes("sys-memory-table"));
  assert.ok(dashHtml.includes("mg-swap-bar"));
  assert.ok(dashHtml.includes("openMemoryEditor"));
  assert.ok(dashHtml.includes("maxThrottlesTotal"));
  assert.ok(dashHtml.includes("totalSeconds"));
  assert.ok(dashHtml.includes("round64"));
  assert.ok(dashHtml.includes("sys.diskBytes"));
  assert.ok(dashHtml.includes("sys.diskVolumesBytes"));
  assert.ok(dashHtml.includes("db.diskVolumesBytes"));
  assert.ok(dashHtml.includes("createdAtTimestamp"));
  assert.ok(dashHtml.includes("systemName"));
  assert.ok(dashHtml.includes("sys.grafanaUrl"));
  assert.ok(!dashHtml.includes("sys.running"));
  assert.ok(!dashHtml.includes("sys.grafanaPath"));
  assert.ok(dashHtml.includes("/d/eveo-all-systems-360/"));
  assert.ok(dashHtml.includes("/d/legalpro-platform-360/"));
  assert.ok(dashHtml.includes("/d/eveo-infra-platform-360/"));
  assert.ok(dashHtml.includes("Azul Ardósia"));

  const monRes = await app.request("/api/v1/monitoring/services", { headers: { Cookie: cookiePair } });
  assert.equal(monRes.status, 200);
  const monJson = await monRes.json();
  assert.ok(Array.isArray(monJson.grafanaDashboards) && monJson.grafanaDashboards.length >= 18);
  assert.ok(monJson.grafanaDashboards.some((d) => Boolean(d.descriptionEn)));
  for (const uid of [
    "eveo-all-systems-360",
    "eveo-infra-platform-360",
    "agrointel-platform-360",
    "contdigital-platform-360",
    "legalpro-platform-360",
    "insight-platform-360",
    "aios-matraix-platform-360",
    "colibri-platform-360",
    "ars-factory-platform-360",
    "cidade-do-agro-platform-360",
    "nadia-platform-360",
    "marketing-platform-360",
    "edital-reader-platform-360"
  ]) {
    assert.ok(monJson.grafanaDashboards.some((d) => String(d.url || "").includes(uid)), "missing grafana dashboard " + uid);
  }
  assert.ok(Array.isArray(monJson.observabilityStack) && monJson.observabilityStack.some((s) => Boolean(s.roleEn)));
  assert.equal((await app.request("/metrics", { headers: { Cookie: cookiePair } })).status, 401);

  // Tempo TraceQL q={} search parses spanSet/spanSets & sorts newest first
  const origFetch = globalThis.fetch;
  let capturedTempoUrl = "";
  globalThis.fetch = async (url) => {
    capturedTempoUrl = String(url);
    return new Response(JSON.stringify({
      traces: [
        { traceID: "000111222333444555666", rootServiceName: "ars-factory", rootTraceName: "GET /ready", startTimeUnixNano: "1798380040000000000", durationMs: 1, spanSet: { matched: 1 } },
        { traceID: "aaa111222333444555666", rootServiceName: "ars-factory", rootTraceName: "GET /older", startTimeUnixNano: "1798380000000000000", durationMs: 4, spanSet: { matched: 1 } },
        { traceID: "bbb111222333444555666", rootServiceName: "ars-factory", rootTraceName: "GET /newer", startTimeUnixNano: "1798380030000000000", durationMs: 12, spanSets: [{ matched: 3 }] }
      ],
      metrics: { completedJobs: 1, totalJobs: 1 }
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const tempoRes = await app.request("/api/v1/observability/tempo?limit=10", { headers: { Cookie: cookiePair } });
    assert.equal(tempoRes.status, 200);
    assert.ok(capturedTempoUrl.includes("q=%7B%7D") && capturedTempoUrl.includes("limit=200"), "Tempo search must pass q={} & wide limit window");
    const tempoJson = await tempoRes.json();
    assert.equal(tempoJson.available, true);
    assert.equal(tempoJson.traces.length, 2);
    assert.equal(tempoJson.traces[0].traceId, "bbb111222333444555666");
    assert.equal(tempoJson.traces[0].spans, 3);
    assert.equal(tempoJson.traces[1].spans, 1);
  } finally {
    globalThis.fetch = origFetch;
  }

  // Persistence & workspace preference endpoints enforce auth and strict Zod validation
  assert.equal((await app.request("/api/v1/preferences")).status, 401);
  assert.equal((await app.request("/api/v1/observability/persistence")).status, 401);
  assert.equal((await app.request("/api/v1/ops/memory-policies")).status, 401);

  const prefsGet = await app.request("/api/v1/preferences", { headers: { Cookie: cookiePair } });
  assert.equal(prefsGet.status, 200);
  const prefsBody = await prefsGet.json();
  assert.equal(prefsBody.palette, "slate-blue");
  assert.equal(prefsBody.persisted, false);

  const badPrefs = await app.request("/api/v1/preferences", {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookiePair },
    body: JSON.stringify({ palette: "evil-palette", theme: "dark", language: "pt", sidebarSide: "left" })
  });
  assert.equal(badPrefs.status, 400);

  const okPrefs = await app.request("/api/v1/preferences", {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookiePair },
    body: JSON.stringify({ palette: "emerald-mineral", theme: "light", language: "en", sidebarSide: "right" })
  });
  assert.equal(okPrefs.status, 200);
  const savedPrefs = await okPrefs.json();
  assert.equal(savedPrefs.ok, true);
  assert.equal(savedPrefs.palette, "emerald-mineral");
  assert.equal(savedPrefs.sidebarSide, "right");

  const persistSummary = await app.request("/api/v1/observability/persistence", { headers: { Cookie: cookiePair } });
  assert.equal(persistSummary.status, 200);
  assert.equal((await persistSummary.json()).available, false);

  assert.equal((await app.request("/api/v1/ops/memory-policies?system=../../etc", { headers: { Cookie: cookiePair } })).status, 400);
  assert.equal((await app.request("/api/v1/ops/memory-policies?system=tempo-agro", { headers: { Cookie: cookiePair } })).status, 200);

  // Logout expires cookie
  const logoutRes = await app.request("/api/v1/auth/logout", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookiePair }
  });
  assert.equal(logoutRes.status, 200);
  assert.ok((logoutRes.headers.get("set-cookie") || "").includes("Max-Age=0"));
});
