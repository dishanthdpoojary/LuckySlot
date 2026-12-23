import EmbeddedPostgres from "embedded-postgres"
import { randomBytes, randomInt } from "node:crypto"
import { spawn, execFileSync } from "node:child_process"
import { readFileSync, mkdtempSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import postgres from "postgres"

async function main() {
  const task = process.argv[2],
    port = randomInt(30000, 55000),
    password = randomBytes(24).toString("hex")
  if (task !== "test" && task !== "browser") throw Error("Test runner only.")
  const folder = mkdtempSync(join(tmpdir(), "luckyslot-"))
  const pg = new EmbeddedPostgres({
    databaseDir: join(folder, "pg"),
    user: "lucky",
    password,
    port,
    authMethod: "scram-sha-256",
    persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    postgresFlags: ["-h", "127.0.0.1", "-c", "wal_level=logical"],
    onLog: (line) => {
      if (/FATAL/.test(line)) console.warn(line.split("\n")[0])
    },
  })
  await pg.initialise()
  await pg.start()
  const uri = `postgres://lucky:${password}@127.0.0.1:${port}/postgres`
  const sql = postgres(uri, { max: 1 })
  try {
    await sql.unsafe(readFileSync("supabase/migrations/001_core.sql", "utf8"))
    await sql.unsafe(readFileSync("tests/host-fixture.sql", "utf8"))
    for (const file of ["002_supabase", "003_runtime", "004_manual", "005_admin_sessions"])
      await sql.unsafe(
        readFileSync("supabase/migrations/" + file + ".sql", "utf8"),
      )
    const reset = await sql.unsafe(
      readFileSync("supabase/reset-runtime-password.sql", "utf8").split(
        "select pg_temp.lucky_reset_runtime() as",
      )[0],
    )
    if (!reset) throw Error("Missing SQL function")
    const [{ runtime_key: runtimeKey }] =
      await sql`select pg_temp.lucky_reset_runtime() as runtime_key`
    await sql`create table lucky.demo_images(key text primary key, data bytea not null)`
    await sql`grant insert,select on lucky.demo_images to lucky_runtime`
    await sql`set role anon`
    await sql`select * from public.public_token_state`
    for (const query of [
      "select * from lucky.bookings",
      "insert into public.public_token_state values(gen_random_uuid(),1,'Available')",
    ]) {
      const code = await sql.unsafe(query).then(
        () => null,
        (e) => e.code,
      )
      if (code !== "42501") throw Error("Public privilege check failed.")
    }
    await sql`reset role`
    console.log("Anonymous permissions checked")
    const pass = randomBytes(18).toString("base64url")
    console.log("PostgreSQL ready")
    const webPort = 3197
    const origin = `http://127.0.0.1:${webPort}`
    const env = {
      ...process.env,
      LUCKY_TEST_DATABASE: "1",
      LUCKY_MODE: "MANUAL",
      LUCKY_PAYMENT_PHONE: "+971501234567",
      DATABASE_URL: uri.replace(
        "lucky:" + password,
        "lucky_runtime:" + runtimeKey,
      ),
      APP_ORIGIN: origin,
    }
    for (const args of [[], ["--check"]]) {
      execFileSync(
        process.execPath,
        ["--import", "tsx", "scripts/bootstrap.ts", ...args],
        {
          env: { ...env, LUCKY_BOOTSTRAP: pass },
          stdio: "inherit",
        },
      )
    }
    const child = spawn(
      process.execPath,
      task === "test"
        ? ["--import", "tsx", "--test", "tests/integration.test.ts"]
        : [
            "node_modules/next/dist/bin/next",
            "dev",
            "--webpack",
            "-H",
            "127.0.0.1",
            "-p",
            String(webPort),
          ],
      { env: task === "test" ? { ...env, LUCKY_BOOTSTRAP: pass } : env, stdio: "inherit" },
    )
    const done = new Promise<void>((resolve) =>
      child.once("exit", (code) => {
        if (code && task !== "browser") process.exitCode = code
        resolve()
      }),
    )
    if (task === "browser") {
      try {
        for (let i = 0; i < 100; i++) {
          if (
            await fetch(origin)
              .then((r) => r.ok)
              .catch(() => false)
          )
            break
          await new Promise((r) => setTimeout(r, 500))
        }
        await (await import("../tests/browser")).run(origin, pass)
      } finally {
        child.kill("SIGTERM")
      }
    }
    await done
    if (process.exitCode) throw Error("Child process failed")
  } finally {
    await sql.end()
    await pg.stop()
  }
}
main().catch((e) => {
  console.error(e)
  process.exit(1)
})
