import { test, after } from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { NextRequest } from "next/server"
import { api } from "../lib/server/api"
import { db, local, digest } from "../lib/server/db"
import { read } from "../lib/server/read"
import { save, operate } from "../lib/server/operations"
assert.ok(local)
const sql = db()
after(() => sql.end())
test("Admin boundary and origin", async () => {
  const origin = process.env.APP_ORIGIN!
  const request = (action: string, source = origin) =>
    api(
      new NextRequest(origin + "/api/" + action, {
        method: "POST",
        headers: {
          origin: source,
          host: new URL(origin).host,
          "x-luckyslot": "1",
        },
        body: "{}",
      }),
      action,
    )
  for (const action of [
    "admin-view",
    "admin-save",
    "admin-command",
    "admin-export",
    "admin-settings",
    "admin-payment-contact",
    "admin-revoke-session",
    "admin-password",
  ])
    await assert.rejects(request(action), { status: 401 })
  await assert.rejects(request("join", "https://example.org"), { status: 403 })
})
test("Admin sessions enforce max 2 devices and support remote logout", async () => {
  const origin = process.env.APP_ORIGIN!
  const pass = process.env.LUCKY_BOOTSTRAP!
  const call = (
    action: string,
    body: object,
    cookie = "",
    ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0",
  ) =>
    api(
      new NextRequest(origin + "/api/" + action, {
        method: "POST",
        headers: {
          origin,
          host: new URL(origin).host,
          "x-luckyslot": "1",
          "user-agent": ua,
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
      action,
    )
  const extractCookie = (res: Response) =>
    (res.headers.get("set-cookie") || "").split(";")[0]
  const res1 = await call(
    "admin-login",
    { passcode: pass },
    "",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0",
  )
  const c1 = extractCookie(res1)
  const res2 = await call(
    "admin-login",
    { passcode: pass },
    "",
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Chrome/126.0.0.0",
  )
  const c2 = extractCookie(res2)
  await assert.rejects(
    call(
      "admin-login",
      { passcode: pass },
      "",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1.15",
    ),
    { status: 409 },
  )
  const view1 = (await (await call("admin-view", {}, c1)).json()) as {
    sessions: {
      id: string
      os: string
      device_type: string
      ip: string
      location: string
      current: boolean
    }[]
  }
  assert.equal(view1.sessions.length, 2)
  assert.ok(!JSON.stringify(view1.sessions).includes("hash"))
  const current = view1.sessions.find((s) => s.current)!
  const other = view1.sessions.find((s) => !s.current)!
  assert.equal(current.os, "Windows")
  assert.equal(other.os, "Android")
  assert.equal(other.device_type, "Mobile phone")
  const revoked = (await (
    await call("admin-revoke-session", { id: other.id }, c1)
  ).json()) as { current: boolean }
  assert.equal(revoked.current, false)
  await assert.rejects(call("admin-view", {}, c2), { status: 401 })
  const res3 = await call(
    "admin-login",
    { passcode: pass },
    "",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1.15",
  )
  const c3 = extractCookie(res3)
  await call("admin-revoke-session", { others: true }, c3)
  await assert.rejects(call("admin-view", {}, c1), { status: 401 })
  await call("admin-logout", {}, c3)
})
test("Atomic lifecycle, privacy, expiry, races and permanence", async () => {
  const [admin] = await sql`select id from lucky.admin_users`
  await sql`update lucky.settings set owner='+919876543210'`
  const input = {
    token_count: 2000,
    name: "Test",
    description: "",
    draw_date: null,
    publish: true,
  }
  const { id } = await sql.begin((tx) => save(tx, admin.id, input, "test.webp"))
  assert.equal((await sql`select * from lucky.tokens`).length, 2000)
  await assert.rejects(sql`update lucky.campaigns set token_count=2001`)
  await assert.rejects(
    sql.begin((tx) => save(tx, admin.id, input, "second.webp")),
  )
  const guests =
    await sql`insert into lucky.member_sessions(hash,phone,expires_at) values(${digest("a")},'+919876543210',now()+interval '1 hour'),(${digest("b")},'+919876543210',now()+interval '1 hour') returning id,phone`
  let version = 1
  const op = (body: object, i = -1) =>
    sql.begin((tx) =>
      operate(
        tx,
        i < 0 ? admin.id : null,
        i < 0 ? null : { id: guests[i].id, phone: guests[i].phone },
        { campaign: id, version, ...body },
      ),
    )
  const reserve = (numbers: number[], i = 0, request_id = randomUUID()) =>
    op({ op: "reserve", request_id, numbers, member_name: "Test Person" }, i)
  const state = async (next: string) => {
    await op({ op: "state", next })
    version++
  }
  const view = () => sql.begin((tx) => read(tx, true, undefined))
  assert.ok(!("confirmation_text" in (await view()).config))
  const rows = async () =>
    (await view()).entries.filter((r) => r.status === "Pending")
  const change = (
    action: string,
    entries: { id: string; revision: number }[],
  ) => op({ op: "change", action, rows: entries, reason: "Correction" })
  const conflict = await Promise.allSettled([
    reserve([2000, 3]),
    reserve([2000], 1),
  ])
  assert.equal(conflict.filter((r) => r.status === "fulfilled").length, 1)
  await assert.rejects(reserve([15, 2000]))
  assert.equal((await view()).statuses[14], "Available")
  await assert.rejects(
    sql.begin((tx) =>
      save(tx, admin.id, { ...input, id, version, token_count: 100 }),
    ),
  )
  await state("PAUSED")
  await assert.rejects(reserve([1]), /temporarily/)
  await state("OPEN")
  await change("cancel", await rows())
  assert.equal((await view()).statuses[1999], "Available")
  await sql.begin((tx) =>
    save(tx, admin.id, { ...input, id, version, token_count: 20 }),
  )
  version++
  assert.equal((await view()).statuses.length, 20)
  await sql.begin((tx) =>
    save(tx, admin.id, { ...input, id, version, token_count: 2000 }),
  )
  version++
  assert.equal((await view()).statuses.length, 2000)
  await op({
    op: "reserve",
    request_id: randomUUID(),
    member_name: "Example Person",
    phone: "+971501234567",
    numbers: [6, 8],
  })
  const original = await rows()
  await change("extend", [original[0]])
  await assert.rejects(change("cancel", original))
  await op({ op: "change", action: "move", rows: [original[1]], to: 9 })
  assert.equal((await view()).statuses[7], "Available")
  await assert.rejects(
    op({ op: "change", action: "move", rows: [(await rows())[0]], to: 9 }),
  )
  assert.equal((await rows()).length, 2)
  await change("clear", await rows())
  assert.equal((await rows()).length, 0)
  const request = randomUUID()
  await reserve([11, 12], 0, request)
  await reserve([11, 12], 0, request)
  const other = await sql.begin((tx) => read(tx, false, guests[1].id))
  assert.ok(!other.entries.some((r) => r.number === 11))
  const publicData = await sql.begin((tx) => read(tx, false, undefined))
  assert.ok(!JSON.stringify(publicData).includes("Test Person"))
  assert.deepEqual(
    Object.keys(
      (await sql`select * from public.public_token_state limit 1`)[0],
    ),
    ["campaign_id", "number", "status"],
  )
  const pending = await rows()
  assert.equal(pending.length, 2)
  await sql`update lucky.booking_tokens set expires_at=now()-interval '1 second' where id=${pending[0].id}`
  const race = await Promise.allSettled([
    change("approve", [pending[0]]),
    reserve([pending[0].number], 1),
  ])
  assert.equal(race[0].status, "rejected")
  assert.equal(race[1].status, "fulfilled")
  await assert.rejects(change("approve", [pending[0]]))
  assert.ok((await view()).entries.some((r) => r.status === "Expired"))
  await state("CLOSED")
  await assert.rejects(op({ op: "draw" }))
  await change("approve", await rows())
  const confirmed = (await view()).entries.filter(
    (e) => e.status === "Confirmed",
  )
  await assert.rejects(change("cancel", confirmed))
  await change("reverse", confirmed)
  await change("approve", await rows())
  const draws = await Promise.all([op({ op: "draw" }), op({ op: "draw" })])
  assert.deepEqual(draws[0], draws[1])
  const [result] = await sql`select * from lucky.draw_results`
  assert.deepEqual(result.snapshot, [11, 12])
  assert.equal(result.display_name, "Member •••")
  await assert.rejects(sql`delete from lucky.draw_results`)
  await assert.rejects(
    sql`update lucky.tokens set number=number where number=11`,
  )
  await assert.rejects(sql`update lucky.booking_tokens set status='Pending'`)
  version++
  await state("ARCHIVED")
  const empty = await sql.begin((tx) => save(tx, admin.id, input, "empty.webp"))
  await op({ campaign: empty.id, version: 1, op: "state", next: "CLOSED" })
  await assert.rejects(op({ campaign: empty.id, version: 2, op: "draw" }))
  assert.equal((await view()).results.length, 1)
})
test("One-token draft, deletion, expiry toggle and guest limits", async () => {
  const [admin] = await sql`select id from lucky.admin_users`
  const [c] =
    await sql`select id,version from lucky.campaigns where state='CLOSED'`
  await sql.begin((tx) =>
    operate(tx, admin.id, null, {
      op: "state",
      campaign: c.id,
      version: c.version,
      next: "ARCHIVED",
    }),
  )
  const input = {
    name: "Example",
    token_count: 1,
    description: "",
    publish: false,
    draw_date: "2027-03-07",
  }
  const draft = await sql.begin((tx) =>
    save(tx, admin.id, input, "unused.webp"),
  )
  await sql.begin((tx) =>
    operate(tx, admin.id, null, {
      op: "state",
      campaign: draft.id,
      version: 1,
      next: "DELETE",
    }),
  )
  assert.equal(
    (await sql`select * from lucky.tokens where campaign_id=${draft.id}`)
      .length,
    0,
  )
  await sql`update lucky.settings set expiry=false,limit_tokens=1,limit_pending=1`
  const created = await sql.begin((tx) =>
    save(tx, admin.id, { ...input, token_count: 2, publish: true }, "two.webp"),
  )
  const [guest] = await sql`select id,phone from lucky.member_sessions limit 1`
  const reserve = (numbers: number[]) =>
    sql.begin((tx) =>
      operate(
        tx,
        null,
        { id: guest.id, phone: guest.phone },
        {
          op: "reserve",
          request_id: randomUUID(),
          member_name: "Test Guest",
          campaign: created.id,
          version: 1,
          numbers,
        },
      ),
    )
  await assert.rejects(reserve([1, 2]), /distinct/)
  await reserve([1])
  await assert.rejects(reserve([2]), /limit/)
  const data = await sql.begin((tx) => read(tx, true, undefined))
  assert.equal(data.entries[0].expires_at, null)
  assert.equal(data.campaign?.draw_date, "2027-03-07")
})
