import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import { config } from "../config.js";

type OtelAttrValue = { stringValue: string } | { intValue: string };
interface OtelSpanRecord {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: number;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes: Array<{ key: string; value: OtelAttrValue }>;
  status: { code: number };
}

const traceCtx = new AsyncLocalStorage<{ traceId: string; spanId: string }>();
const pendingSpans: OtelSpanRecord[] = [];
let flushTimer: ReturnType<typeof setInterval> | null = null;

function isOtelEnabled(): boolean {
  return config.nodeEnv !== "test" && process.env.OTEL_ENABLED !== "false" && Boolean(config.observability.otelTracesUrl);
}

function encodeAttrs(attrs: Record<string, string | number | boolean | undefined>): Array<{ key: string; value: OtelAttrValue }> {
  const out: Array<{ key: string; value: OtelAttrValue }> = [];
  for (const [key, val] of Object.entries(attrs)) {
    if (val === undefined) continue;
    if (typeof val === "number" && Number.isFinite(val)) {
      out.push({ key, value: { intValue: String(Math.round(val)) } });
    } else {
      out.push({ key, value: { stringValue: String(val) } });
    }
  }
  return out;
}

function toUnixNano(baseWallMs: number, startHr: bigint, endHr: bigint): [string, string] {
  const baseNs = BigInt(Math.floor(baseWallMs)) * 1_000_000n;
  const durNs = endHr > startHr ? endHr - startHr : 100_000n;
  return [baseNs.toString(), (baseNs + durNs).toString()];
}

function enqueueSpan(span: OtelSpanRecord): void {
  if (!isOtelEnabled()) return;
  if (pendingSpans.length >= 256) pendingSpans.shift();
  pendingSpans.push(span);
  if (!flushTimer) {
    flushTimer = setInterval(() => {
      void flushOtelSpans();
    }, 1500);
    flushTimer.unref();
  }
}

export async function flushOtelSpans(): Promise<void> {
  if (!pendingSpans.length || !isOtelEnabled()) return;
  const batch = pendingSpans.splice(0, 64);
  try {
    await fetch(config.observability.otelTracesUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resourceSpans: [{
          resource: {
            attributes: encodeAttrs({
              "service.name": config.serviceName || "ars-factory",
              "service.version": config.serviceVersion || "1.0.0",
              "deployment.environment": config.nodeEnv || "production"
            })
          },
          scopeSpans: [{
            scope: { name: "ars-factory.tracer", version: "1.0.0" },
            spans: batch
          }]
        }]
      }),
      signal: AbortSignal.timeout(1500)
    });
  } catch {
    // Never impact application traffic when OTel Collector is unreachable
  }
}

export async function runWithHttpTrace(
  method: string,
  path: string,
  fn: () => Promise<number>
): Promise<void> {
  if (!isOtelEnabled()) {
    await fn();
    return;
  }
  const traceId = randomBytes(16).toString("hex");
  const spanId = randomBytes(8).toString("hex");
  const wallStart = Date.now();
  const hrStart = process.hrtime.bigint();
  let status = 200;
  let errMsg: string | undefined;
  try {
    status = await traceCtx.run({ traceId, spanId }, fn);
  } catch (err) {
    status = 500;
    errMsg = err instanceof Error ? err.message : "Unhandled error";
    throw err;
  } finally {
    const [startNs, endNs] = toUnixNano(wallStart, hrStart, process.hrtime.bigint());
    enqueueSpan({
      traceId,
      spanId,
      name: `${method} ${path}`,
      kind: 2,
      startTimeUnixNano: startNs,
      endTimeUnixNano: endNs,
      attributes: encodeAttrs({
        "http.method": method,
        "http.route": path,
        "http.status_code": status,
        ...(errMsg ? { "error.message": errMsg.slice(0, 120) } : {})
      }),
      status: { code: status >= 500 ? 2 : 1 }
    });
  }
}

export async function traceSpan<T>(
  name: string,
  attrs: Record<string, string | number | boolean | undefined>,
  fn: () => Promise<T>
): Promise<T> {
  const parent = traceCtx.getStore();
  if (!isOtelEnabled() || !parent) return fn();
  const spanId = randomBytes(8).toString("hex");
  const wallStart = Date.now();
  const hrStart = process.hrtime.bigint();
  let ok = true;
  try {
    return await traceCtx.run({ traceId: parent.traceId, spanId }, fn);
  } catch (err) {
    ok = false;
    throw err;
  } finally {
    const [startNs, endNs] = toUnixNano(wallStart, hrStart, process.hrtime.bigint());
    enqueueSpan({
      traceId: parent.traceId,
      spanId,
      parentSpanId: parent.spanId,
      name,
      kind: 3,
      startTimeUnixNano: startNs,
      endTimeUnixNano: endNs,
      attributes: encodeAttrs(attrs),
      status: { code: ok ? 1 : 2 }
    });
  }
}
