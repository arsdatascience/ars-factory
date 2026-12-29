import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { getObservabilityOverview } from "./observability.js";
import { callOpsAgent } from "./ops.js";
import { listIncidents, listServiceSlos } from "./p0-governance.js";
import { getLatestCnappPosture, syncAndGetDoraScorecard } from "./p1-intelligence.js";
import { listSyntheticMonitors } from "./p2-observability.js";
import { getGitTeamOverview } from "./git-team-sync.js";

export type ReportDatasetKey =
  | "overview_host"
  | "systems"
  | "containers"
  | "slos"
  | "incidents"
  | "cves"
  | "cnapp"
  | "dora"
  | "synthetics"
  | "git_team"
  | "anomalies"
  | "backups";

export type ReportFormat = "pdf" | "xlsx" | "csv";

export interface ReportSection {
  key: ReportDatasetKey;
  title: string;
  headers: string[];
  rows: string[][];
}

function fmtGb(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes)) return "0 GB";
  return (bytes / 1073741824).toFixed(2) + " GB";
}

function fmtMb(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes)) return "0 MB";
  return (bytes / 1048576).toFixed(1) + " MB";
}

export async function collectReportSections(
  datasets: ReportDatasetKey[],
  systemFilter?: string
): Promise<ReportSection[]> {
  const sys = systemFilter && systemFilter !== "all" ? systemFilter : null;
  const needOverview = datasets.some((d) =>
    ["overview_host", "systems", "containers", "anomalies", "backups"].includes(d)
  );

  const [overviewRaw, slosRes, incRes, doraRes, cnappRes, synRes, gitRes, cveRes] = await Promise.all([
    needOverview ? getObservabilityOverview() : Promise.resolve(null),
    datasets.includes("slos") ? listServiceSlos() : Promise.resolve(null),
    datasets.includes("incidents") ? listIncidents(120) : Promise.resolve(null),
    datasets.includes("dora") ? syncAndGetDoraScorecard() : Promise.resolve(null),
    datasets.includes("cnapp") ? getLatestCnappPosture() : Promise.resolve(null),
    datasets.includes("synthetics") ? listSyntheticMonitors() : Promise.resolve(null),
    datasets.includes("git_team") ? getGitTeamOverview() : Promise.resolve(null),
    datasets.includes("cves")
      ? callOpsAgent<{
          findings?: Array<{
            severity: string;
            cveId: string;
            osvId: string;
            systemSlug: string;
            containerName: string;
            packageName: string;
            installedVersion: string;
            fixedVersion: string;
          }>;
        }>("/v1/ops/cve-tracker", { timeoutMs: 8000 })
      : Promise.resolve(null)
  ]);

  const overview = overviewRaw as {
    host?: {
      cpuPercent?: number;
      cpuCores?: number;
      load?: { m1?: number };
      memory?: { usedBytes?: number; usedPercent?: number; totalBytes?: number };
      swap?: { usedBytes?: number; usedPercent?: number; totalBytes?: number };
      diskRoot?: { usedBytes?: number; usedPercent?: number; availableBytes?: number };
      network?: { rxBytesPerSec?: number; txBytesPerSec?: number; tcpCurrEstab?: number };
    };
    traefik?: { rps?: number; p95Ms?: number };
    systems?: Array<{ slug: string; name: string; containers?: number; cpuPercent?: number; memoryBytes?: number; diskBytes?: number }>;
    containers?: { topMemory?: Array<Record<string, unknown>> };
    backups?: { restic?: Array<Record<string, unknown>> };
    triageRecords?: Array<{ source: string; severity: string; title: string; status: string; verificationNote: string }>;
  } | null;

  const sections: ReportSection[] = [];

  if (datasets.includes("overview_host") && overview?.host) {
    const h = overview.host;
    sections.push({
      key: "overview_host",
      title: "Host EVEO · CPU, RAM, Swap & Disco",
      headers: ["Indicador", "Valor", "Detalhe"],
      rows: [
        ["CPU Host", `${h.cpuPercent ?? 0}%`, `${h.cpuCores ?? 0} vCPUs · Load ${h.load?.m1 ?? 0}`],
        ["RAM Usada", fmtGb(h.memory?.usedBytes), `${h.memory?.usedPercent ?? 0}% de ${fmtGb(h.memory?.totalBytes)}`],
        ["Swap Usada", fmtGb(h.swap?.usedBytes), `${h.swap?.usedPercent ?? 0}% de ${fmtGb(h.swap?.totalBytes)}`],
        ["Disco Raiz (/)", fmtGb(h.diskRoot?.usedBytes), `${h.diskRoot?.usedPercent ?? 0}% (${fmtGb(h.diskRoot?.availableBytes)} livres)`],
        ["Rede Host RX / TX", `${fmtMb(h.network?.rxBytesPerSec)}/s`, `TX ${fmtMb(h.network?.txBytesPerSec)}/s · TCP Estab ${h.network?.tcpCurrEstab ?? 0}`],
        ["Traefik Edge", `${overview.traefik?.rps ?? 0} rps`, `p95 ${overview.traefik?.p95Ms ?? 0} ms`]
      ]
    });
  }

  if (datasets.includes("systems") && overview) {
    const list = (overview.systems || []).filter((s) => !sys || s.slug === sys);
    sections.push({
      key: "systems",
      title: "Sistemas em Produção",
      headers: ["Slug", "Nome", "Containers", "CPU %", "RAM", "Disco"],
      rows: list.map((s) => [
        s.slug,
        s.name,
        String(s.containers ?? 0),
        `${Number(s.cpuPercent ?? 0).toFixed(1)}%`,
        fmtGb(s.memoryBytes),
        fmtGb(s.diskBytes)
      ])
    });
  }

  if (datasets.includes("containers") && overview) {
    const list = (overview.containers?.topMemory || []).slice(0, 100);
    sections.push({
      key: "containers",
      title: "Containers Docker (Top Memória/CPU)",
      headers: ["Container", "Projeto/Sistema", "CPU %", "RAM", "Status"],
      rows: list.map((c: Record<string, unknown>) => [
        String(c.name || "—"),
        String(c.project || c.systemSlug || "—"),
        `${Number(c.cpuPercent ?? 0).toFixed(1)}%`,
        fmtMb(Number(c.memoryBytes ?? 0)),
        String(c.state || "running")
      ])
    });
  }

  if (datasets.includes("slos") && slosRes) {
    const items = slosRes.items.filter((s) => !sys || s.systemSlug === sys);
    sections.push({
      key: "slos",
      title: "SLOs & Error Budgets (P0)",
      headers: ["Sistema", "SLO", "Meta %", "SLI Atual %", "Error Budget %", "Burn 1h", "Status"],
      rows: items.map((s) => [
        s.systemSlug,
        s.name,
        s.targetPercent.toFixed(2),
        s.latestEval ? s.latestEval.sliCurrentPercent.toFixed(2) : "—",
        s.latestEval ? s.latestEval.errorBudgetRemainingPercent.toFixed(1) : "—",
        s.latestEval ? `${s.latestEval.burnRate1h.toFixed(2)}x` : "—",
        s.latestEval ? s.latestEval.status : "pending"
      ])
    });
  }

  if (datasets.includes("incidents") && incRes) {
    const items = incRes.items.filter((i) => !sys || i.systemSlug === sys);
    sections.push({
      key: "incidents",
      title: "Incidentes & MTTA/MTTR (P0)",
      headers: ["Chave", "Sistema", "Severidade", "Status", "Título", "MTTA (s)", "MTTR (s)"],
      rows: items.map((i) => [
        i.incidentKey,
        i.systemSlug,
        i.severity.toUpperCase(),
        i.status,
        i.title,
        i.mttaSeconds !== null ? String(i.mttaSeconds) : "—",
        i.mttrSeconds !== null ? String(i.mttrSeconds) : "—"
      ])
    });
  }

  if (datasets.includes("cves") && cveRes?.available && cveRes.data?.findings) {
    const items = cveRes.data.findings.filter((f) => !sys || f.systemSlug === sys).slice(0, 250);
    sections.push({
      key: "cves",
      title: "Vulnerabilidades CVEs (OSV.dev)",
      headers: ["Severidade", "CVE / OSV", "Sistema", "Container", "Pacote", "Instalada", "Fix"],
      rows: items.map((f) => [
        f.severity,
        f.cveId || f.osvId,
        f.systemSlug,
        f.containerName,
        f.packageName,
        f.installedVersion,
        f.fixedVersion || "—"
      ])
    });
  }

  if (datasets.includes("cnapp") && cnappRes) {
    const items = cnappRes.findings.filter((f) => !sys || f.systemSlug === sys).slice(0, 250);
    sections.push({
      key: "cnapp",
      title: `CNAPP Docker CIS Benchmark (Score ${cnappRes.overallScore}%)`,
      headers: ["Severidade", "Controle", "Sistema", "Container", "Achado", "Remediação"],
      rows: items.map((f) => [f.severity, f.controlId, f.systemSlug, f.containerName, f.title, f.remediation])
    });
  }

  if (datasets.includes("dora") && doraRes) {
    const items = doraRes.bySystem.filter((d) => !sys || d.systemSlug === sys);
    sections.push({
      key: "dora",
      title: `Scorecard DORA 30d (Geral: ${doraRes.overall.tier})`,
      headers: ["Sistema", "Deploys 30d", "Deploys/sem", "Lead Time (s)", "CFR %", "Tier"],
      rows: items.map((d) => [
        d.systemSlug,
        String(d.deployments30d),
        String(d.deploysPerWeek),
        String(d.avgLeadTimeSec),
        `${d.changeFailureRatePct}%`,
        d.tier
      ])
    });
  }

  if (datasets.includes("synthetics") && synRes) {
    const items = synRes.items.filter((m) => !sys || m.systemSlug === sys);
    sections.push({
      key: "synthetics",
      title: "Monitores Sintéticos HTTP/JSON (P2)",
      headers: ["Sistema", "Monitor", "URL", "HTTP", "Latência (ms)", "Resultado"],
      rows: items.map((m) => [
        m.systemSlug,
        m.name,
        m.url,
        m.latestRun?.httpStatus !== null && m.latestRun?.httpStatus !== undefined ? String(m.latestRun.httpStatus) : "—",
        m.latestRun ? String(m.latestRun.latencyMs) : "—",
        m.latestRun ? (m.latestRun.passed ? "PASS" : `FAIL: ${m.latestRun.errorMessage}`) : "PENDING"
      ])
    });
  }

  if (datasets.includes("git_team") && gitRes) {
    const items = gitRes.collaborators.filter((c) => !sys || c.systemSlug === sys);
    sections.push({
      key: "git_team",
      title: "Git & Versões da Equipe",
      headers: ["Colaborador", "Repositório", "Sistema", "Branch", "Commit", "Ahead/Behind", "Status"],
      rows: items.map((c) => [
        c.userName || c.actorHandle,
        c.repoFullName,
        c.systemSlug,
        c.branchName,
        c.commitSha.slice(0, 10),
        `+${c.aheadBy} / -${c.behindBy}`,
        c.syncStatus
      ])
    });
  }

  if (datasets.includes("anomalies") && overview) {
    const recs = (overview as { triageRecords?: Array<{ source: string; severity: string; title: string; status: string; verificationNote: string }> }).triageRecords || [];
    sections.push({
      key: "anomalies",
      title: "Anomalias & Auto-Triagem",
      headers: ["Fonte", "Severidade", "Título", "Status", "Nota de Verificação"],
      rows: recs.map((r) => [r.source, r.severity, r.title, r.status, r.verificationNote || "—"])
    });
  }

  if (datasets.includes("backups") && overview) {
    const restic = overview.backups?.restic || [];
    sections.push({
      key: "backups",
      title: "Backups Restic (Cloudflare R2)",
      headers: ["Banco / Repositório", "Snapshots", "Último Backup", "Status"],
      rows: restic.map((b: Record<string, unknown>) => [
        String(b.repo || b.name || "—"),
        String(b.snapshots ?? "—"),
        String(b.lastBackupAt || b.ageHours || "—"),
        b.ok ? "OK" : "VERIFICAR"
      ])
    });
  }

  return sections;
}

function csvEscape(v: string): string {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function renderReportBuffer(
  format: ReportFormat,
  sections: ReportSection[]
): Promise<{ buffer: Buffer; contentType: string; ext: string }> {
  if (format === "csv") {
    const lines: string[] = [];
    for (const sec of sections) {
      lines.push(csvEscape(`[${sec.title}]`));
      lines.push(sec.headers.map(csvEscape).join(","));
      for (const row of sec.rows) lines.push(row.map(csvEscape).join(","));
      lines.push("");
    }
    const bom = Buffer.from("\uFEFF" + lines.join("\r\n"), "utf8");
    return { buffer: bom, contentType: "text/csv; charset=utf-8", ext: "csv" };
  }

  if (format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Ars Factory 360";
    wb.created = new Date();
    const usedNames = new Set<string>();
    for (const sec of sections) {
      let baseName = sec.title.replace(/[*?:\\/[\]]/g, " ").trim().slice(0, 28) || sec.key;
      let sheetName = baseName;
      let idx = 2;
      while (usedNames.has(sheetName)) {
        sheetName = `${baseName.slice(0, 25)}_${idx++}`;
      }
      usedNames.add(sheetName);
      const ws = wb.addWorksheet(sheetName);
      const headerRow = ws.addRow(sec.headers);
      headerRow.font = { bold: true };
      for (const row of sec.rows) ws.addRow(row);
      ws.columns.forEach((col) => {
        col.width = 22;
      });
    }
    const arr = await wb.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(arr),
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ext: "xlsx"
    };
  }

  // PDF via PDFKit
  const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 36, size: "A4", layout: "landscape" });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(16).font("Helvetica-Bold").text("Ars Factory · Relatório Executivo 360°");
    doc.fontSize(9).font("Helvetica").fillColor("#555555").text(`Gerado em: ${new Date().toLocaleString("pt-BR")} · Seções: ${sections.length}`);
    doc.moveDown(0.8);

    for (const sec of sections) {
      if (doc.y > 490) doc.addPage();
      doc.fillColor("#0f172a").fontSize(12).font("Helvetica-Bold").text(`${sec.title} (${sec.rows.length} registro(s))`);
      doc.moveDown(0.3);
      doc.fontSize(8).font("Helvetica-Bold").fillColor("#334155").text(sec.headers.join("  |  "));
      doc.moveTo(36, doc.y + 2).lineTo(800, doc.y + 2).strokeColor("#cbd5e1").stroke();
      doc.moveDown(0.3);
      doc.font("Helvetica").fontSize(7.5).fillColor("#1e293b");

      if (!sec.rows.length) {
        doc.text("(Sem registros para os filtros selecionados)");
      } else {
        for (const row of sec.rows.slice(0, 120)) {
          if (doc.y > 540) doc.addPage();
          doc.text(row.map((c) => String(c ?? "").slice(0, 60)).join("  |  "));
        }
        if (sec.rows.length > 120) {
          doc.fillColor("#64748b").text(`... +${sec.rows.length - 120} registros omitidos no PDF (use XLSX/CSV para exportação completa).`);
        }
      }
      doc.moveDown(0.8);
    }

    doc.end();
  });

  return { buffer: pdfBuffer, contentType: "application/pdf", ext: "pdf" };
}
