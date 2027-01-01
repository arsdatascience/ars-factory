import net from "node:net";
import tls from "node:tls";
import { config } from "../config.js";

export interface RedisTelemetry {
  configured: boolean;
  connected: boolean;
  latencyMs: number | null;
  dbSize: number | null;
  usedMemoryHuman: string | null;
  error?: string;
}

interface ParsedRedisUrl {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db: number;
  useTls: boolean;
}

function parseRedisUrl(rawUrl: string): ParsedRedisUrl | null {
  const clean = rawUrl.trim();
  if (!clean) return null;
  try {
    const u = new URL(clean);
    if (u.protocol !== "redis:" && u.protocol !== "rediss:") return null;
    const dbRaw = u.pathname.replace(/^\/+/, "");
    const db = dbRaw && /^\d+$/.test(dbRaw) ? Number(dbRaw) : 0;
    return {
      host: u.hostname,
      port: u.port ? Number(u.port) : 6379,
      username: u.username ? decodeURIComponent(u.username) : undefined,
      password: u.password ? decodeURIComponent(u.password) : undefined,
      db,
      useTls: u.protocol === "rediss:"
    };
  } catch {
    return null;
  }
}

function encodeRespCommand(args: string[]): Buffer {
  let out = `*${args.length}\r\n`;
  for (const arg of args) {
    const buf = Buffer.from(arg, "utf8");
    out += `$${buf.length}\r\n${arg}\r\n`;
  }
  return Buffer.from(out, "utf8");
}

function parseRespReply(buf: Buffer, offset = 0): { value: unknown; nextOffset: number } | null {
  if (offset >= buf.length) return null;
  const prefix = String.fromCharCode(buf[offset]);
  const lineEnd = buf.indexOf("\r\n", offset);
  if (lineEnd === -1) return null;
  const header = buf.toString("utf8", offset + 1, lineEnd);

  if (prefix === "+") return { value: header, nextOffset: lineEnd + 2 };
  if (prefix === "-") return { value: new Error(header), nextOffset: lineEnd + 2 };
  if (prefix === ":") return { value: Number(header), nextOffset: lineEnd + 2 };
  if (prefix === "$") {
    const len = Number(header);
    if (len === -1) return { value: null, nextOffset: lineEnd + 2 };
    const start = lineEnd + 2;
    const end = start + len;
    if (buf.length < end + 2) return null;
    return { value: buf.toString("utf8", start, end), nextOffset: end + 2 };
  }
  if (prefix === "*") {
    const count = Number(header);
    if (count === -1) return { value: null, nextOffset: lineEnd + 2 };
    const arr: unknown[] = [];
    let cursor = lineEnd + 2;
    for (let i = 0; i < count; i++) {
      const item = parseRespReply(buf, cursor);
      if (!item) return null;
      arr.push(item.value);
      cursor = item.nextOffset;
    }
    return { value: arr, nextOffset: cursor };
  }
  return { value: header, nextOffset: lineEnd + 2 };
}

/**
 * Lightweight zero-dependency RESP2 client using `node:net`/`node:tls`.
 * Avoids extra npm supply-chain surface while supporting AUTH, SELECT, GET, SET EX, INCR, DEL, PING, INFO.
 */
export class MinimalRedisClient {
  private cooldownUntil = 0;
  private socket: net.Socket | null = null;
  private connectPromise: Promise<net.Socket> | null = null;
  private queue: Array<{
    resolve: (v: unknown) => void;
    reject: (e: Error) => void;
  }> = [];
  private recvBuf = Buffer.alloc(0);

  constructor(private readonly urlProvider: () => string = () => config.redisUrl) {}

  isConfigured(): boolean {
    return parseRedisUrl(this.urlProvider()) !== null;
  }

  private resetSocket(err?: Error): void {
    const sock = this.socket;
    this.socket = null;
    this.connectPromise = null;
    this.recvBuf = Buffer.alloc(0);
    if (sock && !sock.destroyed) {
      sock.destroy();
    }
    const pending = this.queue.splice(0);
    const reason = err || new Error("Redis connection closed");
    for (const q of pending) q.reject(reason);
  }

  private async ensureConnected(): Promise<net.Socket> {
    if (this.socket && !this.socket.destroyed && this.socket.writable) {
      return this.socket;
    }
    if (Date.now() < this.cooldownUntil) {
      throw new Error("Redis temporarily in reconnect cooldown");
    }
    if (this.connectPromise) return this.connectPromise;

    const parsed = parseRedisUrl(this.urlProvider());
    if (!parsed) throw new Error("REDIS_URL is not configured");

    this.connectPromise = (async () => {
      const sock = await new Promise<net.Socket>((resolve, reject) => {
        const s = parsed.useTls
          ? tls.connect({ host: parsed.host, port: parsed.port, servername: parsed.host, rejectUnauthorized: true })
          : net.createConnection({ host: parsed.host, port: parsed.port });
        const timer = setTimeout(() => {
          s.destroy();
          reject(new Error("Redis connect timeout"));
        }, 1500);
        s.once(parsed.useTls ? "secureConnect" : "connect", () => {
          clearTimeout(timer);
          resolve(s);
        });
        s.once("error", (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });

      this.socket = sock;
      this.connectPromise = null;
      sock.setKeepAlive(true, 15_000);
      sock.on("data", (chunk: Buffer) => {
        this.recvBuf = Buffer.concat([this.recvBuf, chunk]);
        while (this.queue.length > 0) {
          const parsedReply = parseRespReply(this.recvBuf, 0);
          if (!parsedReply) break;
          this.recvBuf = this.recvBuf.subarray(parsedReply.nextOffset);
          const waiter = this.queue.shift()!;
          if (parsedReply.value instanceof Error) waiter.reject(parsedReply.value);
          else waiter.resolve(parsedReply.value);
        }
      });
      sock.on("error", (err) => {
        this.cooldownUntil = Date.now() + 10_000;
        this.resetSocket(err);
      });
      sock.on("close", () => {
        this.resetSocket();
      });

      if (parsed.password) {
        const authArgs = parsed.username && parsed.username !== "default"
          ? ["AUTH", parsed.username, parsed.password]
          : ["AUTH", parsed.password];
        await this.sendRaw(sock, authArgs);
      }
      if (parsed.db > 0) {
        await this.sendRaw(sock, ["SELECT", String(parsed.db)]);
      }
      return sock;
    })().catch((err) => {
      this.cooldownUntil = Date.now() + 10_000;
      this.connectPromise = null;
      throw err;
    });

    return this.connectPromise;
  }

  private sendRaw(sock: net.Socket, args: string[], timeoutMs = 1500): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.queue.findIndex((q) => q.resolve === wrappedResolve);
        if (idx >= 0) this.queue.splice(idx, 1);
        this.resetSocket(new Error("Redis command timeout"));
        reject(new Error("Redis command timeout"));
      }, timeoutMs);
      const wrappedResolve = (v: unknown) => {
        clearTimeout(timer);
        resolve(v);
      };
      const wrappedReject = (e: Error) => {
        clearTimeout(timer);
        reject(e);
      };
      this.queue.push({ resolve: wrappedResolve, reject: wrappedReject });
      sock.write(encodeRespCommand(args));
    });
  }

  async command(args: string[], timeoutMs = 1500): Promise<unknown> {
    const sock = await this.ensureConnected();
    return this.sendRaw(sock, args, timeoutMs);
  }

  async close(): Promise<void> {
    this.resetSocket();
  }
}

export const sharedRedis = new MinimalRedisClient();

export function redisIsConfigured(): boolean {
  return sharedRedis.isConfigured();
}

export async function redisCommand(args: string[], timeoutMs = 2500): Promise<unknown> {
  return sharedRedis.command(args, timeoutMs);
}

export async function redisPing(): Promise<{ ok: boolean; latencyMs: number | null; error?: string }> {
  if (!sharedRedis.isConfigured()) return { ok: false, latencyMs: null, error: "not_configured" };
  const t0 = Date.now();
  try {
    const reply = await sharedRedis.command(["PING"]);
    return { ok: reply === "PONG", latencyMs: Date.now() - t0 };
  } catch (err) {
    return { ok: false, latencyMs: null, error: err instanceof Error ? err.message : "redis_error" };
  }
}

export async function redisGetJson<T>(key: string): Promise<T | null> {
  if (!sharedRedis.isConfigured()) return null;
  try {
    const raw = await sharedRedis.command(["GET", key]);
    if (typeof raw !== "string") return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function redisSetJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  if (!sharedRedis.isConfigured()) return;
  try {
    const ttl = Math.max(1, Math.floor(ttlSeconds));
    await sharedRedis.command(["SET", key, JSON.stringify(value), "EX", String(ttl)]);
  } catch {
    // Non-fatal cache write failure
  }
}

export async function redisDel(...keys: string[]): Promise<void> {
  if (!sharedRedis.isConfigured() || !keys.length) return;
  try {
    await sharedRedis.command(["DEL", ...keys]);
  } catch {
    // Non-fatal cache invalidation failure
  }
}

export async function redisGetNumber(key: string): Promise<number | null> {
  if (!sharedRedis.isConfigured()) return null;
  try {
    const raw = await sharedRedis.command(["GET", key]);
    if (raw === null || raw === undefined) return 0;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export async function redisIncrementWithTtl(key: string, ttlSeconds: number): Promise<number | null> {
  if (!sharedRedis.isConfigured()) return null;
  try {
    const count = Number(await sharedRedis.command(["INCR", key]));
    if (count === 1) {
      await sharedRedis.command(["EXPIRE", key, String(Math.max(1, Math.floor(ttlSeconds)))]);
    }
    return Number.isFinite(count) ? count : null;
  } catch {
    return null;
  }
}

export async function getRedisTelemetry(): Promise<RedisTelemetry> {
  if (!sharedRedis.isConfigured()) {
    return { configured: false, connected: false, latencyMs: null, dbSize: null, usedMemoryHuman: null };
  }
  const t0 = Date.now();
  try {
    const [pong, dbSizeRaw, infoRaw] = await Promise.all([
      sharedRedis.command(["PING"]),
      sharedRedis.command(["DBSIZE"]),
      sharedRedis.command(["INFO", "memory"])
    ]);
    const infoStr = typeof infoRaw === "string" ? infoRaw : "";
    const memMatch = /used_memory_human:([^\r\n]+)/.exec(infoStr);
    return {
      configured: true,
      connected: pong === "PONG",
      latencyMs: Date.now() - t0,
      dbSize: Number.isFinite(Number(dbSizeRaw)) ? Number(dbSizeRaw) : null,
      usedMemoryHuman: memMatch ? memMatch[1].trim() : null
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      latencyMs: null,
      dbSize: null,
      usedMemoryHuman: null,
      error: err instanceof Error ? err.message : "redis_unavailable"
    };
  }
}
