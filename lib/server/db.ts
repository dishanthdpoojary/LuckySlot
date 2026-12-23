import postgres from "postgres"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto"
import { promisify } from "node:util"
import { parsePhoneNumberFromString } from "libphonenumber-js/max"
import type { Mode } from "../model"
export type Tx = postgres.TransactionSql
export class Problem extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message)
  }
}
export function requireThat(
  condition: unknown,
  message: string,
  status = 409,
): asserts condition {
  if (!condition) throw new Problem(message, status)
}
export const local =
  process.env.LUCKY_TEST_DATABASE === "1" &&
  !process.env.VERCEL &&
  process.env.NODE_ENV !== "production"
export const mode: Mode =
  process.env.LUCKY_MODE === "MANUAL" ? "MANUAL" : "FREE"
const env = process.env
export const url = local ? "" : env.SUPABASE_URL || ""
export const key = local ? "" : env.SUPABASE_PUBLISHABLE_KEY || ""
const safeKey =
  key.startsWith("sb_publishable_") ||
  (() => {
    try {
      return (
        JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString())
          .role === "anon"
      )
    } catch {
      return false
    }
  })()
const allowedOrigin =
  env.APP_ORIGIN &&
  (/^https:\/\/[^/]+$/.test(env.APP_ORIGIN) ||
    (!env.VERCEL &&
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.APP_ORIGIN)))
// Check URLs before passing them to the driver. Some URL errors include the raw input.
export function configurationIssue() {
  if (!env.DATABASE_URL || !URL.canParse(env.DATABASE_URL))
    return "Set DATABASE_URL with a percent-encoded role password."
  const endpoint = new URL(env.DATABASE_URL)
  if (
    !["postgres:", "postgresql:"].includes(endpoint.protocol) ||
    !endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    /%(?![0-9a-f]{2})/i.test(endpoint.password)
  )
    return "Use a PostgreSQL URI without query parameters and encode the password."
  if (local)
    return endpoint.hostname === "127.0.0.1"
      ? null
      : "Tests require a loopback database."
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url))
    return "Set SUPABASE_URL to the HTTPS project URL without a trailing slash."
  const project = new URL(url).hostname.split(".")[0]
  const pool = endpoint.hostname.endsWith(".pooler.supabase.com")
  if (
    pool
      ? endpoint.username !== "lucky_runtime." + project
      : endpoint.hostname !== "db." + project + ".supabase.co" ||
        endpoint.username !== "lucky_runtime"
  )
    return "Use lucky_runtime and the matching project reference in DATABASE_URL."
  if (!safeKey) return "Set SUPABASE_PUBLISHABLE_KEY."
  if (!env.SUPABASE_SERVICE_ROLE_KEY)
    return "Set SUPABASE_SERVICE_ROLE_KEY to the server secret."
  if (!allowedOrigin)
    return "Set APP_ORIGIN to the exact site origin without a trailing slash."
  if (env.LUCKY_MODE !== mode) return "Set LUCKY_MODE to MANUAL or FREE."
  return null
}
export const connected = !configurationIssue()
const globalForDb = globalThis as typeof globalThis & {
  __luckySql?: postgres.Sql
}
export function db() {
  requireThat(connected, "Backend unavailable. Check your configuration.", 503)
  return (globalForDb.__luckySql ??= postgres(env.DATABASE_URL!, {
    max: local ? 10 : 3,
    max_pipeline: 1,
    prepare: false,
    idle_timeout: 60,
    connect_timeout: 7,
    ssl: local
      ? false
      : {
          rejectUnauthorized: true,
          ca:
            env.DATABASE_CA?.trim().replaceAll("\\n", "\n") ||
            readFileSync(
              join(process.cwd(), "supabase", "prod-ca-2021.crt"),
              "utf8",
            ),
        },
  }))
}
export function phone(input: string, country?: "IN" | "AE") {
  const p = parsePhoneNumberFromString(input, {
    defaultCountry: country,
    extract: false,
  })
  requireThat(
    p?.isValid() &&
      (!country || p.country === country) &&
      !p.ext &&
      (!country || /^\+(91[6-9]\d{9}|9715\d{8})$/.test(p.number)),
    "Enter a valid WhatsApp number for the selected country.",
    400,
  )
  return p!.number
}
export function paymentPhone() {
  const value = process.env.LUCKY_PAYMENT_PHONE?.trim()
  return value ? phone(value) : null
}
export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex")
export const secret = () => randomBytes(32).toString("base64url")
const derive = promisify(
  (s: string, salt: string, cb: (e: Error | null, b: Buffer) => void) =>
    scrypt(s, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 ** 2 }, cb),
)
export async function hashPass(s: string, salt = secret()) {
  requireThat(
    s.trim().length >= 14 && s.length <= 128,
    "Use 14 to 128 characters.",
    400,
  )
  return salt + "." + (await derive(s, salt)).toString("hex")
}
export async function verify(s: string, h: string) {
  const candidate = await hashPass(s, h.split(".")[0])
  requireThat(
    candidate.length === h.length &&
      timingSafeEqual(Buffer.from(candidate), Buffer.from(h)),
    "Incorrect passcode.",
    401,
  )
}
export async function throttle(bucket: string, max: number, seconds: number) {
  const sql = db()
  const [r] =
    await sql`insert into lucky.rate_limits as r values(${digest(bucket)},1,now()+make_interval(secs=>${seconds}))
 on conflict(key) do update set hits=case when r.until_at<=now() then 1 else r.hits+1 end,
 until_at=case when r.until_at<=now() then excluded.until_at else r.until_at end returning hits`
  requireThat(r.hits <= max, "Too many attempts. Please try again later.", 429)
  if (r.hits === 1)
    await sql`delete from lucky.rate_limits where until_at<now()-interval '1 day'`
}
export async function session(tx: Tx, admin: boolean, token: string) {
  if (!token) return
  const [row] = admin
    ? await tx`select admin_id as id from lucky.admin_sessions where hash=${digest(token)} and revoked_at is null and expires_at>now() for share`
    : await tx`select id,phone from lucky.member_sessions where hash=${digest(token)} and revoked_at is null and expires_at>now() for share`
  return row
}
export async function audit(
  tx: Tx,
  admin: string | null,
  action: string,
  detail: string,
  actor = admin ? "Organizer" : "Member",
) {
  await tx`insert into lucky.activity_logs(admin_id,actor,action,detail) values(${admin},${actor},${action},${detail})`
}
