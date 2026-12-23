import { mode, paymentPhone, requireThat, type Tx } from "./db"
import { expire, lock } from "./operations"
import {
  csv,
  labels,
  type AdminSession,
  type Campaign,
  type Config,
  type Entry,
  type Result,
  type Status,
} from "../model"
export async function read(
  tx: Tx,
  admin: boolean,
  guest: string | undefined,
  selected?: string,
  adminHash?: string,
) {
  const privateNumber = paymentPhone()
  const [base] = await tx`
    with picked as (
      select id, name, description, image_key, token_count, state,
             to_char(draw_date,'YYYY-MM-DD') as draw_date, version
      from lucky.campaigns
      where mode=${mode}
        and ${admin && selected ? tx`id=${selected}` : tx`state not in ('DRAFT','ARCHIVED')`}
      limit 1
    )
    select
      (select row_to_json(s) from (
        select owner, countries, minutes, expiry, limit_tokens, limit_pending,
               announcement, booking_text, version
        from lucky.settings
      ) s) as config,
      (select row_to_json(p) from picked p) as campaign,
      exists(
        select 1 from lucky.booking_tokens a
        join picked p on p.id=a.campaign_id
        where a.status='Pending' and a.expires_at<=clock_timestamp()
      ) as has_due,
      coalesce((
        select json_agg(r order by r.created_at desc) from (
          select r.campaign_id, t.number, r.display_name, c.name, c.image_key,
                 r.candidate_count, r.created_at
          from lucky.draw_results r
          join lucky.tokens t on t.id=r.winner_token_id
          join lucky.campaigns c on c.id=r.campaign_id
          where c.mode=${mode}
        ) r
      ), '[]'::json) as results,
      ${
        admin
          ? tx`coalesce((
              select json_agg(cs order by cs.created_at desc) from (
                select id, name, description, image_key, token_count, state,
                       to_char(draw_date,'YYYY-MM-DD') as draw_date, version, created_at
                from lucky.campaigns
                where mode=${mode}
              ) cs
            ), '[]'::json)`
          : tx`'[]'::json`
      } as campaigns`
  const config = base.config as Config
  const c = (base.campaign || undefined) as Campaign | undefined
  if (admin && selected) requireThat(c, "Campaign unavailable.", 404)
  if (c && base.has_due) {
    await lock(tx, c.id)
    await expire(tx, c.id)
  }
  const needDetails = Boolean(c || guest || admin)
  const details = needDetails
    ? (
        await tx`
          select
            ${
              c
                ? tx`coalesce((
                    select array_agg(coalesce(a.status,'Available') order by t.number)
                    from lucky.tokens t
                    left join lucky.booking_tokens a on t.id=a.token_id and a.status in ('Confirmed','Pending')
                    where t.campaign_id=${c.id} and t.number<=${c.token_count}
                  ), '{}'::text[])`
                : tx`'{}'::text[]`
            } as statuses,
            ${
              (admin && c) || guest
                ? tx`coalesce((
                    select json_agg(e order by e.created_at desc, e.number) from (
                      select a.id, a.booking_id, t.number, a.status, a.expires_at,
                             b.reference, b.member_name, b.phone, b.created_at,
                             c.name item, a.revision, b.version booking_version,
                             case when ${admin} then a.reason end reason
                      from lucky.booking_tokens a
                      join lucky.bookings b on b.id=a.booking_id
                      join lucky.tokens t on t.id=a.token_id
                      join lucky.campaigns c on c.id=a.campaign_id
                      where c.mode=${mode} and ${admin ? tx`a.campaign_id=${c!.id}` : tx`b.guest_session_id=${guest!}`}
                    ) e
                  ), '[]'::json)`
                : tx`'[]'::json`
            } as entries,
            ${
              admin
                ? tx`coalesce((
                    select json_agg(l order by l.id desc) from (
                      select id, at, actor, action, detail
                      from lucky.activity_logs
                      order by id desc
                      limit 500
                    ) l
                  ), '[]'::json)`
                : tx`'[]'::json`
            } as logs,
            ${
              admin
                ? tx`coalesce((
                    select json_agg(s order by s.current desc, s.last_seen_at desc) from (
                      select id, ip, location, os, device_type, browser,
                             created_at, last_seen_at, expires_at,
                             ${adminHash ? tx`(hash=${adminHash})` : tx`false`} as current
                      from lucky.admin_sessions
                      where revoked_at is null and expires_at > now()
                    ) s
                  ), '[]'::json)`
                : tx`'[]'::json`
            } as sessions`
      )[0]
    : { statuses: [], entries: [], logs: [], sessions: [] }
  const statuses = details.statuses as Status[]
  const entries = details.entries as Entry[]
  const logs = details.logs as { at: string; action: string; detail: string; actor: string }[]
  const sessions = details.sessions as AdminSession[]
  const { owner, countries, limit_tokens, announcement, booking_text } = config
  return {
    hasPaymentPhone: admin ? Boolean(privateNumber) : undefined,
    config: (admin
      ? config
      : { owner, countries, limit_tokens, announcement, booking_text }) as Config,
    campaign: c,
    campaigns: (base.campaigns as Campaign[]) || [],
    statuses,
    entries,
    results: (base.results as Result[]) || [],
    logs,
    sessions,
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
