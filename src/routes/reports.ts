import { Hono } from "hono";
import {
  collectReportSections,
  renderReportBuffer,
  type ReportDatasetKey,
  type ReportFormat
} from "../services/report-generator.js";

export const reportRoutes = new Hono();

const ALLOWED_DATASETS = new Set<ReportDatasetKey>([
  "overview_host",
  "systems",
  "containers",
  "slos",
  "incidents",
  "cves",
  "cnapp",
  "dora",
  "synthetics",
  "git_team",
  "anomalies",
  "backups"
]);

reportRoutes.post("/api/v1/reports/export", async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const format = String(body.format || "pdf").toLowerCase() as ReportFormat;
  if (!["pdf", "xlsx", "csv"].includes(format)) {
    return c.json({ error: "Invalid format (pdf, xlsx, csv)" }, 400);
  }
  const rawList = Array.isArray(body.datasets) ? body.datasets.map(String) : [];
  const datasets = rawList.filter((d): d is ReportDatasetKey => ALLOWED_DATASETS.has(d as ReportDatasetKey));
  if (!datasets.length) {
    return c.json({ error: "Select at least one dataset" }, 400);
  }
  const systemFilter = typeof body.systemSlug === "string" ? body.systemSlug.trim() : undefined;
  const sections = await collectReportSections(datasets, systemFilter);
  const { buffer, contentType, ext } = await renderReportBuffer(format, sections);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="ars-factory-relatorio-${stamp}.${ext}"`,
      "Cache-Control": "no-store"
    }
  });
});
