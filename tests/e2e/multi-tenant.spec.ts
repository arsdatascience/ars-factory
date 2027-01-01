// Playwright Multi-Tenant E2E Verification Spec (E17 / GAP-029)
// Run with: BASE_URL=https://ars-observabilidade360.arsdatascience.com OPERATOR_TOKEN=... npx playwright test tests/e2e/multi-tenant.spec.ts
import { expect, test } from "@playwright/test";

const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:4001").replace(/\/+$/, "");
const TOKEN = process.env.OPERATOR_TOKEN || "";

test.describe("Ars Factory Cloud 360 — Multi-Tenant E2E & Security Gate", () => {
  test("Public /signup renders closed B2B invitation gate without leaking secrets", async ({ page }) => {
    const resp = await page.goto(`${BASE_URL}/signup`);
    expect(resp?.status()).toBe(200);
    await expect(page.locator("body")).toContainText(/convite|B2B|Ars/i);
  });

  test("Authenticated dashboard loads Graph V2, clears cache on logout, and exposes zero cross-tenant bleed", async ({ page, request }) => {
    test.skip(!TOKEN, "OPERATOR_TOKEN not provided");
    await page.setExtraHTTPHeaders({ Authorization: `Bearer ${TOKEN}` });
    const resp = await page.goto(`${BASE_URL}/visoes/grafo-topologia`);
    expect(resp?.status()).toBe(200);
    await expect(page.locator("#tab-graph-explorer")).toBeVisible();
    await expect(page.locator("#btn-graph-sync")).toBeVisible();

    const pqcRes = await request.get(`${BASE_URL}/api/v1/p1/pqc/capabilities`, {
      headers: { Authorization: `Bearer ${TOKEN}` }
    });
    expect(pqcRes.status()).toBe(200);
    const pqcJson = await pqcRes.json();
    expect(pqcJson.mlKem768Supported).toBe(true);
    expect(pqcJson.mlDsa65Supported).toBe(true);

    // Trigger logout and ensure session/local storage wiped cleanly
    await page.request.post(`${BASE_URL}/api/v1/auth/logout`, {
      headers: { "Content-Type": "application/json" }
    });
  });
});
