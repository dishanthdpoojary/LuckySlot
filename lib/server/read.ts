import { mode, paymentPhone, type Tx } from "./db"
import { expire, lock, readSettings } from "./operations"
import { csv, labels, type Entry } from "../model"
export async function read(
  tx: Tx,
  admin: boolean,
  guest: string | undefined,
  selected?: string,
) {
  const config = await readSettings(tx)
  const privateNumber = paymentPhone()
  if (privateNumber && config.owner === privateNumber) config.owner = ""
  const [active] =
    await tx`select id from lucky.campaigns where mode=${mode} and state not in ('DRAFT','ARCHIVED')`
  const id = admin && selected ? selected : active?.id
  const c = id ? await lock(tx, id) : undefined
  if (c) await expire(tx, c.id)
  const campaigns = admin
    ? await tx`select *,to_char(draw_date,'YYYY-MM-DD') as draw_date from lucky.campaigns where mode=${mode} order by created_at desc`
    : []
  const results =
    await tx`select r.campaign_id,t.number,r.display_name,c.name,c.image_key,r.candidate_count,r.created_at from lucky.draw_results r join lucky.tokens t on t.id=r.winner_token_id join lucky.campaigns c on c.id=r.campaign_id where c.mode=${mode} order by r.created_at desc`
  const statuses = c
    ? (
        await tx`select coalesce(a.status,'Available') as status from lucky.tokens t left join lucky.booking_tokens a on t.id=a.token_id and a.status in ('Confirmed','Pending') where t.campaign_id=${c.id} and t.number<=${c.token_count} order by t.number`
      ).map((r) => r.status)
    : []
  const entries =
    (admin && c) || guest
      ? await tx<
          Entry[]
        >`select a.id,a.booking_id,t.number,a.status,a.expires_at,b.reference,b.member_name,b.phone,b.created_at,c.name item,a.revision,b.version booking_version,case when ${admin} then a.reason end reason
 from lucky.booking_tokens a join lucky.bookings b on b.id=a.booking_id join lucky.tokens t on t.id=a.token_id join lucky.campaigns c on c.id=a.campaign_id
 where c.mode=${mode} and ${admin ? tx`a.campaign_id=${c!.id}` : tx`b.guest_session_id=${guest!}`}
 order by b.created_at desc,t.number`
      : []
  const logs = admin
    ? await tx`select at,actor,action,detail from lucky.activity_logs order by id desc limit 500`
    : []
  const { owner, countries, limit_tokens, announcement, booking_text } = config
  return {
    hasPaymentPhone: admin ? Boolean(privateNumber) : undefined,
    config: admin
      ? config
      : { owner, countries, limit_tokens, announcement, booking_text },
    campaign: c,
    campaigns,
    statuses,
    entries,
    results,
    logs,
    members: admin ? new Set(entries.map((r) => r.phone)).size : 0,
    serverTime: Date.now(),
  }
}
export function report(data: Awaited<ReturnType<typeof read>>) {
  const active = new Set(
    data.entries
      .filter((e) => ["Confirmed", "Pending"].includes(e.status))
      .map((e) => e.number),
  )
  return csv([
    [
      "Token",
      "Status",
      "Name",
      "WhatsApp",
      "Reference",
      "Booked UTC",
      "Expires UTC",
      "Reason",
    ],
    ...data.entries.map((e) => [
      e.number,
      labels(mode, e.status),
      e.member_name,
      e.phone,
      e.reference,
      new Date(e.created_at).toISOString(),
      e.expires_at ? new Date(e.expires_at).toISOString() : "",
      e.reason || "",
    ]),
    ...data.statuses.flatMap((_, i) =>
      active.has(i + 1) ? [] : [[i + 1, "Available", "", "", "", "", "", ""]],
    ),
  ])
}
