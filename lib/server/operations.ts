import { randomBytes, randomInt } from "node:crypto"
import { z } from "zod"
import { paused, type Campaign, type Config } from "../model"
import { type Tx, audit, requireThat, mode, phone } from "./db"
const id = z.uuid(),
  version = z.int().positive(),
  num = z.int().min(1).max(2000)
const name = z
  .string()
  .trim()
  .min(1)
  .max(70)
  .regex(/^[\p{L}\p{M} .’'-]+$/u)
  .regex(/\p{L}/u)
const mobile = z
  .string()
  .max(26)
  .transform((s) => phone(s, s.trim().startsWith("+971") ? "AE" : "IN"))
const plain = (length: number) =>
  z
    .string()
    .trim()
    .max(length)
    .refine(
      (s) => !/(https?:|www\.|upi:|wa\.me|[a-z0-9]\.[a-z]{2,}\b)/i.test(s),
      "Links are not allowed.",
    )
export const campaignSchema = z.object({
  id: id.optional(),
  version: version.optional(),
  name: plain(100).pipe(z.string().min(1)),
  description: plain(600),
  token_count: num,
  draw_date: z.iso.date().nullable(),
  publish: z.boolean(),
})
export const settingsSchema = z.object({
  owner: z
    .string()
    .max(26)
    .transform((s) => phone(s)),
  countries: z
    .array(z.enum(["IN", "AE"]))
    .min(1)
    .max(2),
  limit_pending: z.int().min(1).max(100),
  limit_tokens: z.int().min(1).max(100),
  minutes: z.int().min(1).max(10080),
  expiry: z.boolean(),
  announcement: plain(300),
  booking_text: plain(300),
  version,
})
export async function readSettings(tx: Tx, lockForBooking = false) {
  const [config] = await tx<Config[]>`
    select owner, countries, minutes, expiry, limit_tokens, limit_pending,
           announcement, booking_text, version
    from lucky.settings ${lockForBooking ? tx`for share` : tx``}`
  return config
}
const target = { campaign: id, version }
const reservation = z.object({
  ...target,
  numbers: z.array(num).min(1).max(100),
  member_name: name,
  consent: z.boolean().default(false),
  request_id: id,
  phone: z.string().max(26).optional(),
})
export const commands = z.discriminatedUnion("op", [
  reservation.extend({ op: z.literal("reserve") }),
  z.object({
    ...target,
    op: z.literal("state"),
    next: z.enum(["OPEN", "PAUSED", "CLOSED", "ARCHIVED", "DELETE"]),
  }),
  z.object({
    ...target,
    op: z.literal("edit"),
    booking: id,
    booking_version: version,
    member_name: name,
    phone: mobile,
  }),
  z.object({
    ...target,
    op: z.literal("change"),
    action: z.enum(["approve", "cancel", "reverse", "extend", "move", "clear"]),
    rows: z
      .array(z.object({ id, revision: version, booking_version: version }))
      .min(1)
      .max(2000),
    reason: z.string().trim().max(240).optional(),
    to: num.optional(),
  }),
  z.object({ ...target, op: z.literal("draw") }).strict(),
])
export async function lock(tx: Tx, campaign: string) {
  const [c] =
    await tx`select *,to_char(draw_date,'YYYY-MM-DD') as draw_date from lucky.campaigns where id=${campaign} and mode=${mode} for update`
  requireThat(c, "Campaign unavailable.", 404)
  return c as Campaign
}
// Every writer takes the campaign mutex first, then token locks in numeric order.
async function lockNumbers(tx: Tx, c: string, ns: number[]) {
  return tx`select id,number from lucky.tokens where campaign_id=${c} and number in ${tx(ns)} order by number for update`
}
export async function expire(tx: Tx, c: string) {
  const due =
    await tx`select t.number from lucky.booking_tokens a join lucky.tokens t on t.id=a.token_id where a.campaign_id=${c} and status='Pending' and expires_at<=clock_timestamp()`
  if (!due.length) return
  const ts = await lockNumbers(
    tx,
    c,
    due.map((t) => t.number),
  )
  const rows =
    await tx`update lucky.booking_tokens set status='Expired',reason='Time elapsed' where token_id in ${tx(ts.map((t) => t.id))} and status='Pending' and expires_at<=clock_timestamp() returning id`
  if (rows.length)
    await audit(
      tx,
      null,
      "Pending → Expired",
      rows.map((r) => r.id).join(", "),
      "System",
    )
}
export async function save(
  tx: Tx,
  admin: string,
  raw: unknown,
  image?: string,
) {
  const { id, version, publish, ...data } = campaignSchema.parse(raw)
  let c: Campaign | undefined
  if (id) {
    c = await lock(tx, id)
    requireThat(
      c.version === version && !["ARCHIVED", "DRAWN"].includes(c.state),
      "This draw changed. Refresh before editing.",
    )
    await expire(tx, id)
    if (data.token_count < c.token_count) {
      const high =
        await tx`select t.number from lucky.tokens t join lucky.booking_tokens a on a.token_id=t.id where t.campaign_id=${id} and t.number>${data.token_count} and a.status in ('Confirmed','Pending') order by number for update of t`
      requireThat(
        !high.length,
        "Cannot remove reserved tokens " + high.map((t) => t.number).join(", "),
      )
    }
  }
  const image_key = image || c?.image_key
  requireThat(image_key, "Choose an item image.", 400)
  if (publish)
    requireThat(
      (await tx`select owner from lucky.settings`)[0].owner,
      "Set the organizer WhatsApp number in Settings first.",
    )
  const state =
    publish && (!c || c.state === "DRAFT") ? "OPEN" : c?.state || "DRAFT"
  const fields = { ...data, image_key, state }
  const [row] = id
    ? await tx`update lucky.campaigns set ${tx(fields)} where id=${id} returning id`
    : await tx`insert into lucky.campaigns ${tx({ ...fields, mode })} returning id`
  await audit(
    tx,
    admin,
    id ? "Campaign updated" : "Campaign created",
    row.id + " · " + state + " · " + data.token_count,
  )
  return row
}
export async function operate(
  tx: Tx,
  admin: string | null,
  guest: { id: string; phone: string } | null,
  input: unknown,
) {
  const p = commands.parse(input)
  requireThat(admin || (guest && p.op === "reserve"), "Sign in first.", 401)
  const c = await lock(tx, p.campaign)
  if (p.op === "draw") {
    const [old] =
      await tx`select id from lucky.draw_results where campaign_id=${c.id}`
    if (old) return old
  }
  if (p.op === "reserve") {
    const [old] =
      await tx`select reference,campaign_id,guest_session_id from lucky.bookings where request_id=${p.request_id}`
    if (old) {
      requireThat(
        old.campaign_id === c.id &&
          old.guest_session_id === (guest?.id ?? null),
        "Request already processed.",
      )
      return { reference: old.reference }
    }
  }
  requireThat(
    c.version === p.version,
    "Campaign changed. Review the latest details.",
  )
  requireThat(
    c.state !== "ARCHIVED" && (c.state !== "DRAWN" || p.op === "state"),
    "Draw already finalized.",
  )
  await expire(tx, c.id)
  const config = await readSettings(tx, true)
  const minutes = config.expiry ? config.minutes : null
  if (p.op === "state") {
    const allowed: Record<string, string[]> = {
      DRAFT: ["OPEN", "DELETE"],
      OPEN: ["PAUSED", "CLOSED"],
      PAUSED: ["OPEN", "CLOSED"],
      CLOSED: ["ARCHIVED"],
      DRAWN: ["ARCHIVED"],
    }
    requireThat(
      allowed[c.state]?.includes(p.next),
      "This state change is unavailable.",
    )
    if (p.next === "OPEN")
      requireThat(
        config.owner,
        "Set the organizer WhatsApp number in Settings first.",
      )
    if (p.next === "CLOSED" || p.next === "ARCHIVED") {
      await tx`select id from lucky.tokens where campaign_id=${c.id} order by number for update`
      if (c.state === "CLOSED")
        requireThat(
          !(
            await tx`select 1 from lucky.booking_tokens where campaign_id=${c.id} and status in ('Pending','Confirmed') limit 1`
          ).length,
          "Resolve reservations and run the draw before archiving.",
        )
    }
    if (p.next === "DELETE")
      await tx`delete from lucky.campaigns where id=${c.id}`
    else await tx`update lucky.campaigns set state=${p.next} where id=${c.id}`
    await audit(tx, admin, c.state + " → " + p.next, c.id)
  } else if (p.op === "reserve") {
    requireThat(
      c.state === "OPEN",
      c.state === "PAUSED" ? paused : "Bookings are closed.",
    )
    const numbers = [...new Set(p.numbers)].sort((a, b) => a - b)
    requireThat(
      numbers.length === p.numbers.length &&
        numbers.length <= config.limit_tokens,
      "Choose up to " + config.limit_tokens + " distinct numbers.",
      400,
    )
    const contact = guest?.phone ?? mobile.parse(p.phone)
    requireThat(
      config.countries.includes(contact.startsWith("+91") ? "IN" : "AE"),
      "This country is unavailable.",
      400,
    )
    if (guest) {
      const [r] =
        await tx`select count(distinct b.id)::int as n from lucky.bookings b join lucky.booking_tokens a on a.booking_id=b.id where b.guest_session_id=${guest.id} and a.status='Pending'`
      requireThat(
        r.n < config.limit_pending,
        "Pending booking limit reached. Contact the organizer.",
      )
    }
    const tokens = await lockNumbers(tx, c.id, numbers)
    const taken =
      await tx`select number from lucky.tokens t join lucky.booking_tokens a on t.id=a.token_id where t.campaign_id=${c.id} and number in ${tx(numbers)} and status in ('Pending','Confirmed')`
    const conflicts = numbers.filter(
      (n) => n > c.token_count || taken.some((t) => t.number === n),
    )
    requireThat(
      !conflicts.length,
      "No longer available: " +
        conflicts.join(", ") +
        ". No numbers were booked.",
    )
    const reference = "LS-" + randomBytes(6).toString("hex").toUpperCase()
    const [booking] =
      await tx`insert into lucky.bookings ${tx({ reference, campaign_id: c.id, request_id: p.request_id, member_name: p.member_name, phone: contact, guest_session_id: guest?.id ?? null, consent: !!guest && p.consent })} returning id`
    await tx`insert into lucky.booking_tokens(campaign_id,booking_id,token_id,expires_at) select ${c.id},${booking.id},id,clock_timestamp()+make_interval(mins=>${minutes}) from lucky.tokens where id in ${tx(tokens.map((t) => t.id))}`
    await audit(tx, admin, "Reserved", reference + " · " + numbers.join(", "))
    return { reference }
  } else if (p.op === "edit") {
    const rows =
      await tx`update lucky.bookings set member_name=${p.member_name}, phone=${p.phone},consent=false,version=version+1 where campaign_id=${c.id} and id=${p.booking} and version=${p.booking_version} returning reference`
    requireThat(rows.length, "Booking has changed.")
    await audit(tx, admin, "Member details updated", rows[0].reference)
  } else if (p.op === "change") {
    const ids = p.rows.map((r) => r.id)
    const rows =
      await tx`select a.*,t.number,b.version booking_version from lucky.booking_tokens a join lucky.bookings b on b.id=a.booking_id join lucky.tokens t on t.id=a.token_id where a.campaign_id=${c.id} and a.id in ${tx(ids)} order by t.number for update of a`
    const before = p.action === "reverse" ? "Confirmed" : "Pending"
    requireThat(
      rows.length === ids.length &&
        rows.every(
          (r) =>
            r.status === before &&
            p.rows.some(
              (x) =>
                x.id === r.id &&
                x.revision === r.revision &&
                x.booking_version === r.booking_version,
            ),
        ),
      "These assignments have changed or expired. Review the list.",
    )
    if (p.action === "clear") {
      const [total] =
        await tx`select count(*)::int n from lucky.booking_tokens where campaign_id=${c.id} and status='Pending'`
      requireThat(
        total.n === ids.length,
        "Pending list changed. Review before clearing.",
      )
    }
    const ts = await lockNumbers(tx, c.id, [
      ...rows.map((r) => r.number),
      ...(p.to ? [p.to] : []),
    ])
    let after = "Cancelled"
    if (p.action === "reverse") {
      requireThat(
        p.reason && p.reason.length >= 3,
        "Provide a reversal reason.",
        400,
      )
      after = "Pending"
      await tx`update lucky.booking_tokens set status='Pending',reason=${p.reason},confirmed_at=null,confirmed_by=null,expires_at=clock_timestamp()+make_interval(mins=>${minutes}) where id in ${tx(ids)}`
    } else if (p.action === "approve") {
      after = "Confirmed"
      await tx`update lucky.booking_tokens set status='Confirmed',confirmed_at=clock_timestamp(),confirmed_by=${admin},expires_at=null where id in ${tx(ids)}`
    } else if (p.action === "extend") {
      after = "Extended"
      await tx`update lucky.booking_tokens set expires_at=greatest(clock_timestamp(),expires_at)+make_interval(mins=>${config.minutes}) where id in ${tx(ids)}`
    } else {
      await tx`update lucky.booking_tokens set status='Cancelled',reason=${p.action === "move" ? "Reassigned" : "Organizer release"} where id in ${tx(ids)}`
      if (p.action === "move") {
        const dest = ts.find((t) => t.number === p.to)
        requireThat(
          c.state === "OPEN" &&
            rows.length === 1 &&
            dest &&
            dest.number !== rows[0].number &&
            dest.number <= c.token_count,
          "Choose an available replacement during open bookings.",
        )
        await tx`insert into lucky.booking_tokens(campaign_id,token_id,booking_id,expires_at) values(${c.id},${dest.id},${rows[0].booking_id},${rows[0].expires_at})`
        after = "Moved to " + dest.number
      }
    }
    await audit(
      tx,
      admin,
      before + " → " + after,
      c.id +
        " · " +
        rows.map((r) => r.number + " (" + r.id + ")").join(", ") +
        (p.action === "reverse" ? " · " + p.reason : ""),
    )
  } else {
    requireThat(c.state === "CLOSED", "Close bookings before drawing.")
    await tx`select id from lucky.tokens where campaign_id=${c.id} order by number for update`
    const candidates =
      await tx`select t.id,t.number,b.member_name,b.consent,a.status from lucky.tokens t join lucky.booking_tokens a on a.token_id=t.id join lucky.bookings b on b.id=a.booking_id where t.campaign_id=${c.id} and a.status in ('Confirmed','Pending') order by t.number`
    requireThat(
      candidates.length && !candidates.some((t) => t.status === "Pending"),
      "Resolve pending reservations and confirm at least one token.",
    )
    const winner = candidates[randomInt(candidates.length)]
    const [result] =
      await tx`insert into lucky.draw_results(campaign_id,winner_token_id,snapshot,candidate_count,display_name,consent,drawn_by) values(${c.id},${winner.id},${"{" + candidates.map((t) => t.number).join(",") + "}"}::int[],${candidates.length},${winner.consent ? winner.member_name : "Member •••"},${winner.consent},${admin}) returning id`
    await tx`update lucky.campaigns set state='DRAWN' where id=${c.id}`
    await audit(
      tx,
      admin,
      "Draw finalized",
      c.id +
        " · #" +
        winner.number +
        " of " +
        candidates.length +
        " candidates",
    )
    return result
  }
  return {}
}
