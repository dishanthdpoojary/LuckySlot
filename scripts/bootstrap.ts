import { createInterface } from "node:readline/promises"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { parseEnv } from "node:util"
import { Writable } from "node:stream"
import { createClient } from "@supabase/supabase-js"
import {
  audit,
  configurationIssue,
  db,
  hashPass,
  key,
  local,
  mode,
  Problem,
  requireThat,
  url,
} from "../lib/server/db"

async function masked(prompt: string) {
  requireThat(
    process.stdin.isTTY,
    "Run npm run setup from an interactive terminal.",
  )
  const output = new Writable({
    write(_chunk, _encoding, done) {
      done()
    },
  })
  const rl = createInterface({
    input: process.stdin,
    output,
    terminal: true,
    historySize: 0,
  })
  const abort = new AbortController()
  rl.once("SIGINT", () => abort.abort())
  process.stdout.write(prompt)
  try {
    return await rl.question("", { signal: abort.signal })
  } finally {
    rl.close()
    process.stdout.write("\n")
  }
}

async function newPasscode() {
  if (process.env.LUCKY_BOOTSTRAP) return hashPass(process.env.LUCKY_BOOTSTRAP)
  const value = await masked(
    "Choose a unique administrator passcode (14–128 characters, hidden): ",
  )
  const hash = await hashPass(value)
  requireThat(
    value === (await masked("Repeat passcode: ")),
    "Passcodes did not match. No changes made.",
  )
  return hash
}

// Use only from the operator's local terminal. Do not persist an unverified
// password or overwrite a file that was edited while the prompt was open.
async function replaceDatabasePassword() {
  requireThat(
    !local && !process.env.VERCEL,
    "Update hosted variables in your hosting dashboard.",
  )
  const current = process.env.DATABASE_URL!
  const file = [".env.local", ".env"].find(
    (path) =>
      existsSync(path) &&
      parseEnv(readFileSync(path, "utf8")).DATABASE_URL === current,
  )
  requireThat(file, "Update DATABASE_URL in your local environment file first.")
  const before = readFileSync(file, "utf8")
  const value = await masked(
    "Paste the new lucky_runtime database password (hidden): ",
  )
  requireThat(
    value.length >= 12,
    "Use the new role password from the SQL result.",
  )
  const endpoint = new URL(current)
  endpoint.password = encodeURIComponent(value)
  const updated = before.replace(
    /^DATABASE_URL=[^\r\n]*/m,
    () => "DATABASE_URL=" + endpoint.href,
  )
  requireThat(
    parseEnv(updated).DATABASE_URL === endpoint.href,
    "Could not locate DATABASE_URL. Update it manually.",
  )
  process.env.DATABASE_URL = endpoint.href
  return () => {
    requireThat(
      readFileSync(file, "utf8") === before,
      "Environment file changed during setup. Run setup again.",
    )
    writeFileSync(file, updated, { encoding: "utf8", mode: 0o600 })
    console.log("Verified and saved DATABASE_URL in " + file + ".")
  }
}

async function checkServices() {
  const options = {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  }
  const server = createClient(
    url,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    options,
  )
  const { data } = await server.storage.getBucket("lucky-items")
  requireThat(
    data?.public === false,
    "Check the private lucky-items bucket, server secret and migration 002.",
  )
  console.log("Private image bucket OK.")
  const publicClient = createClient(url, key, options)
  for (const name of ["campaign_state", "public_token_state"]) {
    const { error } = await publicClient
      .from(name)
      .select("campaign_id")
      .limit(0)
    requireThat(
      !error,
      "Check the publishable key and projection grants in migration 002.",
    )
  }
  console.log("Public projection access OK.")
}

async function main() {
  const check = process.argv.includes("--check"),
    rotate = process.argv.includes("--rotate")
  const issue = configurationIssue()
  requireThat(!issue, issue || "Configuration invalid.")
  if (!local) await checkServices()
  const persist =
    !check && process.argv.includes("--database-password")
      ? await replaceDatabasePassword()
      : null
  const sql = db()
  try {
    const [state] = await sql`select current_user as db_role,
      exists(select 1 from lucky.admin_users) as initialized,
      (select owner from lucky.settings) as owner,
      exists(select 1 from pg_constraint where conrelid='lucky.campaigns'::regclass and conname='campaigns_mode_check' and pg_get_constraintdef(oid) like '%MANUAL%') as manual,
      exists(select 1 from information_schema.columns where table_schema='lucky' and table_name='admin_sessions' and column_name='device_type') as session_meta,
      exists(select 1 from lucky.campaigns where state not in ('DRAFT','ARCHIVED') and mode<>${mode}) as other_active,
      (select count(*)::int from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename in ('campaign_state','public_token_state')) as published`
    requireThat(
      state.db_role === "lucky_runtime",
      "Use the limited lucky_runtime database role.",
    )
    persist?.()
    requireThat(
      state.published === 2,
      "Check the Supabase Realtime publication in migration 002.",
    )
    console.log("PostgreSQL connection, role and Realtime publication OK.")
    requireThat(
      mode !== "MANUAL" || state.manual,
      "Apply supabase/migrations/004_manual.sql in Supabase SQL Editor first.",
    )
    requireThat(
      state.session_meta,
      "Apply supabase/migrations/005_admin_sessions.sql in Supabase SQL Editor first.",
    )
    requireThat(
      !state.other_active,
      "There is a current campaign in another mode. Review that campaign before switching.",
    )
    if (!state.owner)
      console.log(
        "Before publishing, set the public WhatsApp number in Admin → Settings.",
      )
    if (check) {
      console.log(
        state.initialized
          ? "Administrator configured."
          : "Run npm run setup to choose your administrator passcode.",
      )
      if (!state.initialized) process.exitCode = 1
      return
    }
    if (state.initialized && !rotate) {
      console.log(
        "Administrator already configured. Existing passcode preserved.",
      )
      return
    }
    requireThat(
      !rotate || state.initialized,
      "No administrator exists yet. Run npm run setup.",
    )
    const hash = await newPasscode()
    await sql.begin(async (tx) => {
      const [account] = rotate
        ? await tx`update lucky.admin_users set passhash=${hash},version=version+1,changed_at=now() returning id`
        : await tx`insert into lucky.admin_users(passhash) values(${hash}) on conflict do nothing returning id`
      requireThat(
        account,
        "Another setup finished first. Existing passcode preserved.",
      )
      await tx`update lucky.admin_sessions set revoked_at=now() where revoked_at is null`
      await audit(
        tx,
        account.id,
        rotate ? "Administrator passcode reset" : "Administrator initialized",
        "Existing sessions revoked",
        "Setup",
      )
    })
    console.log(
      "Administrator ready. Sign in at /admin/login with the passcode you chose.",
    )
  } finally {
    await sql.end({ timeout: 3 })
  }
}
main().catch((error: unknown) => {
  const code = (error as { code?: string })?.code || ""
  const hints: Record<string, string> = {
    "28P01":
      "PostgreSQL rejected the lucky_runtime password. Update DATABASE_URL with that role’s password.",
    "42P01": "Missing tables. Check the SQL migrations in Supabase.",
    "42501": "Check role permissions in migration 003.",
    SELF_SIGNED_CERT_IN_CHAIN:
      "Check the Supabase root certificate or set DATABASE_CA.",
    ENOTFOUND: "Check your project host and network.",
    ABORT_ERR: "Setup cancelled.",
  }
  console.error(
    error instanceof Problem
      ? error.message
      : hints[code] ||
          "Could not complete setup. Check Supabase connectivity, environment variables and migrations.",
  )
  process.exitCode = 1
})
