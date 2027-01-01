import "dotenv/config";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import net from "node:net";
import test from "node:test";
import pg from "pg";

function startMockRespServer(expectedPassword) {
  const store = new Map();
  let authed = !expectedPassword;
  const server = net.createServer((socket) => {
    let buf = "";
    socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      while (buf.length > 0) {
        if (!buf.startsWith("*")) break;
        const lines = buf.split("\r\n");
        const count = Number(lines[0].slice(1));
        if (!Number.isInteger(count) || lines.length < 1 + count * 2 + 1) break;
        const args = [];
        for (let i = 0; i < count; i++) args.push(lines[2 + i * 2]);
        const consumed = lines.slice(0, 1 + count * 2).join("\r\n").length + 2;
        buf = buf.slice(consumed);

        const cmd = args[0].toUpperCase();
        if (cmd === "AUTH") {
          const pass = args.length === 3 ? args[2] : args[1];
          if (pass === expectedPassword) {
            authed = true;
            socket.write("+OK\r\n");
          } else {
            socket.write("-ERR invalid password\r\n");
          }
          continue;
        }
        if (!authed) {
          socket.write("-NOAUTH Authentication required\r\n");
          continue;
        }
        if (cmd === "PING") socket.write("+PONG\r\n");
        else if (cmd === "SET") {
          store.set(args[1], args[2]);
          socket.write("+OK\r\n");
        } else if (cmd === "GET") {
          if (!store.has(args[1])) socket.write("$-1\r\n");
          else {
            const val = String(store.get(args[1]));
            socket.write(`$${Buffer.byteLength(val)}\r\n${val}\r\n`);
          }
        } else if (cmd === "INCR") {
          const next = Number(store.get(args[1]) || 0) + 1;
          store.set(args[1], String(next));
          socket.write(`:${next}\r\n`);
        } else if (cmd === "EXPIRE") socket.write(":1\r\n");
        else if (cmd === "DEL") {
          let removed = 0;
          for (const k of args.slice(1)) if (store.delete(k)) removed++;
          socket.write(`:${removed}\r\n`);
        } else if (cmd === "DBSIZE") socket.write(`:${store.size}\r\n`);
        else if (cmd === "INFO") {
          const info = "used_memory_human:1.25M\r\n";
          socket.write(`$${Buffer.byteLength(info)}\r\n${info}\r\n`);
        } else socket.write("+OK\r\n");
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

test("P0: Zero-dependency Redis RESP2 client executes AUTH, SET EX, GET, INCR, DEL, DBSIZE, INFO", async () => {
  const { server, port } = await startMockRespServer("mock-redis-secret");
  try {
    const { MinimalRedisClient } = await import("../dist/services/redis-client.js");
    const client = new MinimalRedisClient(() => `redis://:mock-redis-secret@127.0.0.1:${port}/0`);
    assert.equal(client.isConfigured(), true);
    assert.equal(await client.command(["PING"]), "PONG");
    assert.equal(await client.command(["SET", "obs:test", "{\"ok\":true}", "EX", "30"]), "OK");
    assert.equal(await client.command(["GET", "obs:test"]), "{\"ok\":true}");
    assert.equal(await client.command(["INCR", "auth:fail:1.2.3.4"]), 1);
    assert.equal(await client.command(["INCR", "auth:fail:1.2.3.4"]), 2);
    assert.equal(await client.command(["DBSIZE"]), 2);
    const info = await client.command(["INFO", "memory"]);
    assert.ok(String(info).includes("used_memory_human:1.25M"));
    assert.equal(await client.command(["DEL", "obs:test"]), 1);
    assert.equal(await client.command(["GET", "obs:test"]), null);
    await client.close();
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test("P0: Cryptographic key separation encrypts with FACTORY_ENCRYPTION_KEY and decrypts legacy API_SECRET_TOKEN payloads", async () => {
  const { config } = await import("../dist/config.js");
  const { decryptSecret, encryptSecret } = await import("../dist/services/crypto-vault.js");

  const prevEnc = config.encryptionKey;
  const prevApi = config.apiSecretToken;
  try {
    config.apiSecretToken = "legacy-api-secret-token-for-vault-fallback-test-001";
    config.encryptionKey = "";
    const legacyCipher = encryptSecret("totp-legacy-secret-BASE32");

    // Rotate to dedicated independent FACTORY_ENCRYPTION_KEY
    config.encryptionKey = "independent-aes256-vault-master-key-2027-rotate-ok";
    assert.equal(decryptSecret(legacyCipher), "totp-legacy-secret-BASE32");

    const newCipher = encryptSecret("totp-new-secret-BASE32");
    assert.equal(decryptSecret(newCipher), "totp-new-secret-BASE32");

    // Tampering must always throw
    const tampered = newCipher.slice(0, -3) + "AAA";
    assert.throws(() => decryptSecret(tampered));
  } finally {
    config.encryptionKey = prevEnc;
    config.apiSecretToken = prevApi;
  }
});

test("P0: AsyncLocalStorage + SECURITY DEFINER bootstrap enforces fail-closed RLS under NOBYPASSRLS role", {
  skip: !process.env.TEST_DATABASE_URL,
  timeout: 25000
}, async () => {
  const schema = "factory_p0_rls_" + randomUUID().replaceAll("-", "");
  const rlsRole = "p0_rls_user_" + randomUUID().replaceAll("-", "").slice(0, 8);
  const rlsPass = "p0_rls_pw_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
  await admin.connect();

  const adminUrl = new URL(process.env.TEST_DATABASE_URL);
  adminUrl.searchParams.set("options", `-c search_path=${schema}`);

  const rlsUrl = new URL(process.env.TEST_DATABASE_URL);
  rlsUrl.username = rlsRole;
  rlsUrl.password = rlsPass;
  rlsUrl.searchParams.set("options", `-c search_path=${schema}`);

  const alphaId = "00000000-0000-4000-a000-000000000301";
  const betaId = "00000000-0000-4000-a000-000000000302";

  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    execFileSync(process.execPath, ["dist/db/migrate.js"], {
      env: { ...process.env, DATABASE_URL: adminUrl.toString(), MIGRATION_DATABASE_URL: adminUrl.toString() },
      timeout: 20000
    });

    await admin.query(`CREATE ROLE ${rlsRole} LOGIN PASSWORD '${rlsPass}' NOSUPERUSER NOBYPASSRLS NOCREATEDB`);
    await admin.query(`GRANT factory_app TO ${rlsRole}`);
    await admin.query(`GRANT USAGE ON SCHEMA ${schema} TO ${rlsRole}`);
    await admin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${schema} TO ${rlsRole}`);
    await admin.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${schema} TO ${rlsRole}`);
    await admin.query(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ${schema} TO ${rlsRole}`);

    // Seed two tenants with identical system_slug ('core-api')
    await admin.query(
      `INSERT INTO ${schema}.tenants (id, slug, name, plan_tier, status) VALUES
        ($1::uuid, 'p0-alpha', 'P0 Alpha', 'enterprise', 'active'),
        ($2::uuid, 'p0-beta', 'P0 Beta', 'enterprise', 'active')`,
      [alphaId, betaId]
    );
    await admin.query(
      `INSERT INTO ${schema}.systems (tenant_id, slug, name, name_en, category) VALUES
        ($1::uuid, 'core-api', 'Alpha Core', 'Alpha Core', 'platform'),
        ($2::uuid, 'core-api', 'Beta Core', 'Beta Core', 'platform')`,
      [alphaId, betaId]
    );
    const keySha = "a".repeat(64);
    await admin.query(
      `INSERT INTO ${schema}.tenant_api_keys (id, tenant_id, name, key_prefix, key_last4, key_sha256, scopes)
       VALUES ($1::uuid, $2::uuid, 'Alpha Key', 'ars_ing_aaaaaa', 'aaaa', $3, '["ingest:otlp"]'::jsonb)`,
      [randomUUID(), alphaId, keySha]
    );

    const rlsPool = new pg.Pool({ connectionString: rlsUrl.toString(), max: 1 });
    try {
      const c = await rlsPool.connect();
      try {
        // 1. Fail-closed when RLS enforced without context
        await c.query("BEGIN");
        await c.query("SELECT set_config('app.enforce_rls', 'on', true), set_config('app.current_tenant_id', 'NONE', true), set_config('app.system_scopes', '', true)");
        const empty = await c.query("SELECT name FROM systems");
        assert.equal(empty.rowCount, 0, "Expected fail-closed 0 rows with no tenant context");

        // 2. SECURITY DEFINER bootstrap works even when RLS context is NONE
        const lk = await c.query("SELECT tenant_id, tenant_slug FROM rls_lookup_api_key($1)", [keySha]);
        assert.equal(lk.rowCount, 1);
        assert.equal(lk.rows[0].tenant_id, alphaId);
        assert.equal(lk.rows[0].tenant_slug, "p0-alpha");
        await c.query("COMMIT");

        // 3. Tenant Alpha ONLY sees Alpha Core
        await c.query("BEGIN");
        await c.query("SELECT set_config('app.enforce_rls', 'on', true), set_config('app.current_tenant_id', $1, true), set_config('app.system_scopes', '*', true)", [alphaId]);
        const alphaRows = await c.query("SELECT name FROM systems");
        assert.deepEqual(alphaRows.rows.map((r) => r.name), ["Alpha Core"]);
        await c.query("COMMIT");

        // 4. Tenant Beta on SAME pooled connection ONLY sees Beta Core
        await c.query("BEGIN");
        await c.query("SELECT set_config('app.enforce_rls', 'on', true), set_config('app.current_tenant_id', $1, true), set_config('app.system_scopes', '*', true)", [betaId]);
        const betaRows = await c.query("SELECT name FROM systems");
        assert.deepEqual(betaRows.rows.map((r) => r.name), ["Beta Core"]);
        await c.query("COMMIT");
      } finally {
        c.release();
      }
    } finally {
      await rlsPool.end();
    }
  } finally {
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => {});
    await admin.query(`DROP ROLE IF EXISTS ${rlsRole}`).catch(() => {});
    await admin.end();
  }
});
