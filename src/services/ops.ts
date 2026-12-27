import { config } from "../config.js";
import { traceSpan } from "./otel.js";

export interface OpsAgentResponse<T = unknown> {
  available: boolean;
  status: number;
  data?: T;
  error?: string;
}

export function opsAgentConfigured(): boolean {
  return config.observability.opsAgentToken.trim().length >= 32;
}

export async function callOpsAgent<T = Record<string, unknown>>(
  path: string,
  options: { method?: "GET" | "POST"; body?: Record<string, unknown>; timeoutMs?: number } = {}
): Promise<OpsAgentResponse<T>> {
  if (!opsAgentConfigured()) {
    return { available: false, status: 503, error: "OPS_AGENT_TOKEN not configured" };
  }

  return traceSpan(
    "ops-agent.request",
    { "http.method": options.method ?? "GET", "rpc.target": path.slice(0, 80) },
    async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
      try {
        const headers: Record<string, string> = {
          Accept: "application/json",
          Authorization: `Bearer ${config.observability.opsAgentToken}`
        };
        const init: RequestInit = {
          method: options.method ?? "GET",
          headers,
          signal: controller.signal
        };
        if (options.body !== undefined) {
          headers["Content-Type"] = "application/json";
          init.body = JSON.stringify(options.body);
        }
        const res = await fetch(`${config.observability.opsAgentUrl}${path}`, init);
        const data = (await res.json().catch(() => ({}))) as T & { error?: string };
        return {
          available: res.status !== 502 && res.status !== 503,
          status: res.status,
          data,
          ...(res.ok ? {} : { error: data.error || `HTTP ${res.status}` })
        };
      } catch (err) {
        return {
          available: false,
          status: 503,
          error: err instanceof Error ? err.message : "Ops agent unreachable"
        };
      } finally {
        clearTimeout(timer);
      }
    }
  );
}
