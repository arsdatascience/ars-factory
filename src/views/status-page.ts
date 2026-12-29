export interface PublicStatusPayload {
  generatedAt: string;
  overallStatus: string;
  systems: Array<{ slug: string; name: string; sliPercent: number; status: string }>;
  activeIncidents: Array<{ key: string; system: string; severity: string; status: string; title: string; openedAt: string }>;
}

function escapeHtml(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderPublicStatusPageHtml(data: PublicStatusPayload, nonce: string): string {
  const bannerLabel =
    data.overallStatus === "major_outage"
      ? "Indisponibilidade Detectada"
      : data.overallStatus === "degraded"
      ? "Operação Parcialmente Degradada"
      : "Todos os Sistemas Operacionais";
  const bannerColor =
    data.overallStatus === "major_outage"
      ? "#dc2626"
      : data.overallStatus === "degraded"
      ? "#d97706"
      : "#059669";

  const sysRows = data.systems
    .map((s) => {
      const ok = s.status === "healthy";
      const badgeColor = ok ? "#059669" : s.status === "warning" ? "#d97706" : "#dc2626";
      const badgeText = ok ? "OPERACIONAL" : s.status.toUpperCase();
      return `<div class="row"><div><strong>${escapeHtml(s.slug)}</strong><div class="sub">${escapeHtml(s.name)}</div></div><div class="right"><span class="mono">${Number(s.sliPercent).toFixed(2)}%</span><span class="pill" data-st="${escapeHtml(badgeColor)}">${escapeHtml(badgeText)}</span></div></div>`;
    })
    .join("");

  const incBlock = data.activeIncidents.length
    ? data.activeIncidents
        .map(
          (i) =>
            `<div class="inc"><strong>[${escapeHtml(i.severity.toUpperCase())}] ${escapeHtml(i.key)} · ${escapeHtml(i.system)}</strong><div>${escapeHtml(i.title)}</div><div class="sub">Status: ${escapeHtml(i.status)} · Aberto em: ${escapeHtml(new Date(i.openedAt).toLocaleString("pt-BR"))}</div></div>`
        )
        .join("")
    : `<div class="empty">Nenhum incidente ativo no momento.</div>`;

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Ars Data Science · Status Page</title>
  <style nonce="${nonce}">
    *{box-sizing:border-box}body{margin:0;font-family:Inter,system-ui,-apple-system,sans-serif;background:#0b1120;color:#e2e8f0;padding:32px 16px}
    .wrap{max-width:880px;margin:0 auto}
    header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:20px}
    h1{margin:0;font-size:22px;font-weight:800;letter-spacing:-.02em}
    .sub{font-size:12px;color:#94a3b8;margin-top:2px}
    .banner{padding:16px 20px;border-radius:14px;background:${bannerColor}22;border:1px solid ${bannerColor}66;color:#f8fafc;font-weight:700;margin-bottom:20px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
    .card{background:#111827;border:1px solid #1e293b;border-radius:14px;padding:18px;margin-bottom:18px}
    .card h2{margin:0 0 12px;font-size:14px;text-transform:uppercase;letter-spacing:.05em;color:#94a3b8}
    .row{display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid #1e293b;gap:12px}
    .row:last-child{border-bottom:none}
    .right{display:flex;align-items:center;gap:10px}
    .mono{font-family:ui-monospace,monospace;font-size:12px;color:#cbd5e1}
    .pill{font-size:10px;font-weight:800;padding:3px 8px;border-radius:999px;background:#05966922;color:#34d399;border:1px solid #05966955}
    .pill[data-st="#d97706"]{background:#d9770622;color:#fbbf24;border-color:#d9770655}
    .pill[data-st="#dc2626"]{background:#dc262622;color:#f87171;border-color:#dc262655}
    .inc{padding:12px;border-radius:10px;background:#dc262618;border:1px solid #dc262644;margin-bottom:8px;font-size:13px}
    .empty{color:#34d399;font-size:13px;padding:8px 0}
    footer{font-size:11px;color:#64748b;text-align:center;margin-top:20px}
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>Ars Data Science · Status Page</h1>
        <div class="sub">Disponibilidade em tempo real dos sistemas em produção (EVEO Cloud)</div>
      </div>
      <div class="mono">Atualizado: ${escapeHtml(new Date(data.generatedAt).toLocaleString("pt-BR"))}</div>
    </header>
    <div class="banner"><span>${escapeHtml(bannerLabel)}</span><span class="mono">${data.systems.length} sistemas · ${data.activeIncidents.length} incidentes</span></div>
    <div class="card"><h2>Incidentes Ativos</h2>${incBlock}</div>
    <div class="card"><h2>Sistemas Monitorados (SLOs)</h2>${sysRows || '<div class="sub">Sem SLOs cadastrados.</div>'}</div>
    <footer>Alimentado automaticamente pelo Ars Factory Painel 360° · Atualização automática a cada 60s</footer>
  </div>
  <script nonce="${nonce}">setTimeout(() => location.reload(), 60000);</script>
</body>
</html>`;
}
