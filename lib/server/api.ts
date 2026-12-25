import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { reportFilename } from "../model"
import {
  audit,
  db,
  local,
  digest,
  secret,
  session,
  phone,
  paymentPhone,
  requireThat,
  verify,
  hashPass,
  throttle,
  Problem,
} from "./db"
import { read, report } from "./read"
import { operate, save, settingsSchema } from "./operations"
import { upload } from "./images"
import { readSessionMeta } from "./sessions"
export const cookieName = (admin: boolean) => (admin ? "ls_admin" : "ls_guest")
const pass = z.string().min(14).max(128)
export async function api(req: NextRequest, action: string) {
  const origin = req.headers.get("origin")
  requireThat(
    origin &&
      (origin === process.env.APP_ORIGIN ||
        (local &&
          origin ===
            process.env.APP_ORIGIN?.replace("127.0.0.1", "localhost"))) &&
      new URL(origin).host === req.headers.get("host") &&
      req.headers.get("x-luckyslot") === "1",
    "Invalid request origin.",
    403,
  )
  const admin = action.startsWith("admin-")
  const cookie = cookieName(admin),
    token = req.cookies.get(cookie)?.value || ""
  const ip = process.env.VERCEL
    ? req.headers.get("x-vercel-forwarded-for")?.split(",")[0] || "unknown"
    : "local"
  const login = action === "admin-login" || action === "join"
  const viewing = ["view", "own", "admin-view"].includes(action)
  if (!viewing)
    await throttle(
      (login ? action : "write") + ip,
      login ? (admin ? 8 : 30) : 150,
      600,
    )
  if (action === "admin-password") await throttle("rotate" + ip, 8, 600)
  if (viewing && process.env.VERCEL) await throttle("read" + ip, 240, 60)
  requireThat(
    Number(req.headers.get("content-length") || 0) <=
      (action === "admin-save" ? 5300000 : 220000),
    "Request is too large.",
    413,
  )
  const fresh = login ? secret() : ""
  const age = admin ? 8 * 3600 : 7 * 86400
  if (action === "reserve" && token.length === 43)
    await throttle("book" + token, 12, 300)
  const result = await db().begin(async (tx) => {
    const user = await session(tx, admin, token)
    if (!login && action !== "view")
      requireThat(user, "Session expired. Please sign in again.", 401)
    if (admin && user && action !== "admin-logout" && action !== "admin-login") {
      const meta = readSessionMeta(req.headers)
      await tx`
        update lucky.admin_sessions
        set
          last_seen_at = now(),
          ip = case when ip='' then ${meta.ip} else ip end,
          location = case when location='' then ${meta.location} else location end,
          os = case when os='' then ${meta.os} else os end,
          device_type = case when device_type='' then ${meta.device_type} else device_type end,
          browser = case when browser='' then ${meta.browser} else browser end
        where hash=${digest(token)}
          and (last_seen_at<now()-interval '2 minutes' or ip='' or os='')`
    }
    if (action === "admin-save") {
      const form = await req.formData()
      const file = form.get("image")
      return save(
        tx,
        user!.id,
        JSON.parse(String(form.get("data"))),
        file instanceof File ? await upload(tx, file) : undefined,
      )
    }
    const body = z.record(z.string(), z.unknown()).parse(await req.json())
    if (action === "admin-payment-contact") {
      const number = paymentPhone()
      requireThat(number, "Payment number is not configured.", 404)
      return { paymentPhone: number }
    }
    if (viewing || action === "admin-export") {
      const data = await read(
        tx,
        admin,
        action === "own" ? user!.id : undefined,
        z.uuid().optional().parse(body.campaign),
        admin ? digest(token) : undefined,
      )
      if (action === "admin-export") {
        await audit(tx, user!.id, "CSV exported", data.campaign?.id || "")
        return report(data)
      }
      return data
    }
    if (action === "join") {
      const country = z.enum(["IN", "AE"]).parse(body.country)
      const number = phone(z.string().max(30).parse(body.number), country)
      requireThat(
        (await tx`select countries from lucky.settings`)[0].countries.includes(
          country,
        ),
        "Country unavailable.",
        400,
      )
      await tx`insert into lucky.member_sessions(hash,phone,expires_at) values(${digest(fresh)},${number},now()+make_interval(secs=>${age}))`
    } else if (action === "admin-login" || action === "admin-password") {
      const [account] = await tx`select * from lucky.admin_users for update`
      requireThat(account, "Administrator setup required.", 503)
      await verify(pass.parse(body.passcode), account.passhash)
      if (login) {
        const [activeCount] =
          await tx`select count(*)::int as n from lucky.admin_sessions where admin_id=${account.id} and revoked_at is null and expires_at>now()`
        requireThat(
          activeCount.n < 2,
          "Maximum 2 devices are already signed in. Log out another device from Settings first.",
          409,
        )
        const meta = readSessionMeta(req.headers)
        await tx`insert into lucky.admin_sessions(hash,admin_id,expires_at,ip,location,os,device_type,browser) values(${digest(fresh)},${account.id},now()+make_interval(secs=>${age}),${meta.ip},${meta.location},${meta.os},${meta.device_type},${meta.browser})`
        await audit(
          tx,
          account.id,
          "Signed in",
          `${meta.os} · ${meta.device_type} · ${meta.ip}`,
        )
      } else {
        requireThat(
          body.passcode !== body.next,
          "Choose a different passcode.",
          400,
        )
        await tx`update lucky.admin_users set passhash=${await hashPass(pass.parse(body.next))},version=version+1,changed_at=now()`
        await tx`update lucky.admin_sessions set revoked_at=now() where revoked_at is null and hash<>${digest(token)}`
        await audit(
          tx,
          account.id,
          "Passcode rotated",
          "Other sessions revoked",
        )
      }
    } else if (action === "admin-revoke-session") {
      if (body.others === true) {
        const revoked =
          await tx`update lucky.admin_sessions set revoked_at=now() where admin_id=${user!.id} and revoked_at is null and hash<>${digest(token)} returning id`
        if (revoked.length)
          await audit(
            tx,
            user!.id,
            "Other sessions logged out",
            revoked.length + (revoked.length === 1 ? " device" : " devices"),
          )
        return { current: false, count: revoked.length }
      }
      const sessionId = z.uuid().parse(body.id)
      const [revoked] =
        await tx`update lucky.admin_sessions set revoked_at=now() where id=${sessionId} and admin_id=${user!.id} and revoked_at is null returning (hash=${digest(token)}) as is_current, os, device_type, ip`
      requireThat(revoked, "Session already logged out.", 404)
      await audit(
        tx,
        user!.id,
        "Session logged out",
        `${revoked.os} · ${revoked.device_type} · ${revoked.ip}`,
      )
      return { current: Boolean(revoked.is_current) }
    } else if (action === "logout" || action === "admin-logout") {
      if (admin)
        await tx`update lucky.admin_sessions set revoked_at=now() where hash=${digest(token)}`
      else
        await tx`update lucky.member_sessions set revoked_at=now() where hash=${digest(token)}`
    } else if (action === "admin-settings") {
      const config = settingsSchema.parse(body)
      const changed =
        await tx`update lucky.settings set ${tx({ ...config, version: config.version + 1 })} where version=${config.version} returning version`
      requireThat(changed.length, "Settings changed. Refresh before saving.")
      await audit(
        tx,
        user!.id,
        "Settings updated",
        "Version " + changed[0].version,
      )
    } else if (action === "admin-command" || action === "reserve") {
      return operate(
        tx,
        admin ? user!.id : null,
        admin ? null : { id: user!.id, phone: user!.phone },
        admin ? body : { ...body, op: "reserve" },
      )
    } else throw new Problem("Unknown action.", 404)
    return {}
  })
  const response =
    typeof result === "string"
      ? new NextResponse(result, {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": `attachment; filename="${reportFilename}"`,
          },
        })
      : NextResponse.json(result)
  response.headers.set("Cache-Control", "private, no-store")
  if (
    login ||
    action.endsWith("logout") ||
    (action === "admin-revoke-session" &&
      typeof result === "object" &&
      "current" in result &&
      result.current)
  )
    response.cookies.set(cookie, fresh, {
      httpOnly: true,
      secure: !local && origin.startsWith("https:"),
      sameSite: "lax",
      path: "/",
      maxAge: login ? age : 0,
    })
  return response
}
export function failure(error: unknown) {
  const code = (error as { code?: string })?.code
  const [message, status] =
    error instanceof Problem
      ? [error.message, error.status]
      : error instanceof z.ZodError
        ? [
            "Check " +
              (error.issues[0].path.join(".") || "input") +
              ". " +
              error.issues[0].message,
            400,
          ]
        : error instanceof SyntaxError
          ? ["Invalid request.", 400]
          : code === "23505"
            ? ["Already in use. Check the current campaign or token.", 409]
            : code === "P0001" || code === "40P01"
              ? ["Record changed or expired. Refresh and try again.", 409]
              : ["Service unavailable. Check your connection and retry.", 503]
  return NextResponse.json({ error: message }, { status })
}
