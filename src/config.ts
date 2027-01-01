import dotenv from "dotenv";

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 4001),
  host: process.env.HOST || "0.0.0.0",
  nodeEnv: process.env.NODE_ENV || "production",
  logLevel: process.env.LOG_LEVEL || "info",
  serviceName: process.env.SERVICE_NAME || "ars-factory",
  serviceVersion: process.env.SERVICE_VERSION || "1.0.0",
  apiSecretToken: process.env.API_SECRET_TOKEN || "",
  metricsSecretToken: process.env.METRICS_SECRET_TOKEN || "",
  encryptionKey: process.env.FACTORY_ENCRYPTION_KEY || "",
  sessionSecret: process.env.FACTORY_SESSION_SECRET || "",
  edgeSigningKey: process.env.FACTORY_EDGE_SIGNING_KEY || "",
  redisUrl: process.env.REDIS_URL || "",
  databaseUrl: process.env.DATABASE_URL,
  migrationDatabaseUrl: process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL,
  databasePoolUrl: process.env.DATABASE_POOL_URL || process.env.DATABASE_URL,
  dbPoolMax: Math.max(2, Math.min(50, Number(process.env.DB_POOL_MAX || 10))),
  factoryRole: (["all", "web", "worker"].includes(String(process.env.FACTORY_ROLE || "all").toLowerCase())
    ? String(process.env.FACTORY_ROLE || "all").toLowerCase()
    : "all") as "all" | "web" | "worker",
  enforceRls: process.env.FACTORY_ENFORCE_RLS === "true",
  demoMode: process.env.FACTORY_DEMO_MODE === "true",
  isProduction: (process.env.NODE_ENV || "production") === "production",
  cfAccessTeamDomain: (process.env.CF_ACCESS_TEAM_DOMAIN || "blue-haze-418e.cloudflareaccess.com").replace(/^https?:\/\//, "").replace(/\/+$/, ""),
  cfAccessAud: (process.env.CF_ACCESS_AUD || "d2d7effb565bb3193b5fcd1ddb7e9eb9067f7b309820838afc92f3130ec52fb7").split(",")[0].trim(),
  cfAccessAuds: (process.env.CF_ACCESS_AUD || "d2d7effb565bb3193b5fcd1ddb7e9eb9067f7b309820838afc92f3130ec52fb7")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  saasPublicBaseUrl: (process.env.SAAS_PUBLIC_BASE_URL || "https://ars-observabilidade360.arsdatascience.com").replace(/\/+$/, ""),
  observability: {
    prometheusUrl: (process.env.PROMETHEUS_URL || "http://prometheus-uenauovgxblihpw9qyn2juln:9090").replace(/\/+$/, ""),
    lokiUrl: (process.env.LOKI_URL || "http://loki-uenauovgxblihpw9qyn2juln:3100").replace(/\/+$/, ""),
    tempoUrl: (process.env.TEMPO_URL || "http://tempo-uenauovgxblihpw9qyn2juln:3200").replace(/\/+$/, ""),
    otelTracesUrl: (process.env.OTEL_TRACES_URL || "http://otel-collector-uenauovgxblihpw9qyn2juln:4318/v1/traces").replace(/\/+$/, ""),
    grafanaInternalUrl: (process.env.GRAFANA_INTERNAL_URL || "http://grafana-uenauovgxblihpw9qyn2juln:3000").replace(/\/+$/, ""),
    uptimeKumaInternalUrl: (process.env.UPTIME_KUMA_INTERNAL_URL || "http://uptime-kuma-uenauovgxblihpw9qyn2juln:3001").replace(/\/+$/, ""),
    grafanaPublicUrl: (process.env.GRAFANA_PUBLIC_URL || "https://grafana.arsdatascience.com").replace(/\/+$/, ""),
    uptimeKumaPublicUrl: (process.env.UPTIME_KUMA_PUBLIC_URL || "https://uptime.arsdatascience.com").replace(/\/+$/, ""),
    coolifyPublicUrl: (process.env.COOLIFY_PUBLIC_URL || "https://coolify.arsdatascience.com").replace(/\/+$/, ""),
    opsAgentUrl: (process.env.OPS_AGENT_URL || "http://10.0.1.1:9455").replace(/\/+$/, ""),
    opsAgentToken: process.env.OPS_AGENT_TOKEN || "",
    archgateMcpUrl: (process.env.ARCHGATE_MCP_URL || "https://aios-api.arsdatascience.com/api/mcp").replace(/\/+$/, ""),
    archgateMcpApiKey: process.env.ARCHGATE_MCP_API_KEY || "",
    archgateConsoleUrl: (process.env.ARCHGATE_CONSOLE_URL || "https://aifactory.arsdatascience.com.br/archgate").replace(/\/+$/, ""),
    requestTimeoutMs: 4500
  }
};

export const operatorConfigured = /^[A-Za-z0-9._~-]{32,}$/.test(config.apiSecretToken);

