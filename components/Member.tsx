import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useRef, useEffect, useLayoutEffect } from "react"
import { Ban, Check, Clock3, Search, ArrowRight } from "lucide-react"
import { chat, labels, paused, type Entry, type Result } from "@/lib/model"
import {
  useApp,
  Item,
  Stats,
  Pager,
  StatusMark,
  Copy,
  date,
  timeLeft,
} from "./shared"

function TokenHint({ text, booked }: { text: string; booked: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const tip = ref.current!
    const place = () => {
      const button = tip.parentElement!.getBoundingClientRect()
      const center = button.left + button.width / 2
      const edge = tip.offsetWidth / 2 + 8
      const x = Math.max(
        edge,
        Math.min(center, document.documentElement.clientWidth - edge),
      )
      tip.style.marginLeft = x - center + "px"
      tip.classList.toggle("below", button.top < tip.offsetHeight + 12)
    }
    place()
    window.addEventListener("resize", place)
    return () => window.removeEventListener("resize", place)
  }, [text])
  return (
    <span ref={ref} className="token-hint" role="tooltip" id="token-hint">
      {booked && <Ban aria-hidden="true" />}
      {text}
    </span>
  )
}

export function Booking() {
  const router = useRouter()
  const { data, setup, send, busy, notice } = useApp()
  const { campaign: c, statuses, config } = data
  const [selected, choose] = useState<number[]>([]),
    [filter, setFilter] = useState("All"),
    [search, find] = useState(""),
    [page, setPage] = useState(0)
  const request = useRef(""),
    grid = useRef<HTMLDivElement>(null)
  const [hint, setHint] = useState<number | null>(null)
  useEffect(() => {
    if (hint === null) return
    const dismiss = () => setHint(null)
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Element && event.target.closest(".token")))
        dismiss()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss()
    }
    window.addEventListener("keydown", escape)
    window.addEventListener("pointerdown", outside)
    window.addEventListener("scroll", dismiss)
    return () => {
      window.removeEventListener("keydown", escape)
      window.removeEventListener("pointerdown", outside)
      window.removeEventListener("scroll", dismiss)
    }
  }, [hint])
  useEffect(() => {
    const lost = selected.filter((n) => statuses[n - 1] !== "Available")
    if (lost.length) {
      const t = setTimeout(() => {
        notice("No longer available: " + lost.join(", "))
        choose((ns) => ns.filter((n) => !lost.includes(n)))
        request.current = ""
      }, 0)
      return () => clearTimeout(t)
    }
  }, [statuses, selected, notice])
  if (!c)
    return (
      <div className="panel center">
        <h1>No active draw</h1>
        <p>Check back when the organizer opens bookings.</p>
        <Link href="/results">Previous winners</Link>
      </div>
    )
  if (c.state === "DRAWN") return <Winners />
  const open = c.state === "OPEN"
  const list = statuses
    .map((status, i) => ({ n: i + 1, status }))
    .filter((t) =>
      search ? t.n === Number(search) : filter === "All" || filter === t.status,
    )
  const count = Math.ceil(list.length / 100),
    index = Math.min(page, Math.max(0, count - 1))
  const limit = config.limit_tokens
  function toggle(n: number) {
    request.current = ""
    if (selected.includes(n)) choose(selected.filter((i) => i !== n))
    else if (limit === 1) choose([n])
    else if (selected.length >= limit)
      notice("Select up to " + limit + " numbers.")
    else choose([...selected, n].sort((a, b) => a - b))
  }
  return (
    <div className="stack">
      <section className="panel compact">
        <Item c={c} />
        <Stats />
        {config.announcement && <p className="mt-3">{config.announcement}</p>}
      </section>
      {!open && (
        <p className="warning" role="status">
          {c.state === "PAUSED" ? paused : "Bookings are closed."}
        </p>
      )}
      <section className="panel gridPanel stack" ref={grid}>
        <div className="row justify-between">
          <h1>Choose tokens</h1>
          <div className="row legend">
            {["Available", "Selected", "Pending", "Confirmed"].map((s) => (
              <StatusMark key={s} status={s} />
            ))}
          </div>
        </div>
        <div className="tools">
          <label className="relative">
            <Search className="absolute left-3 top-3" />
            <input
              aria-label="Find token"
              placeholder="Find number"
              inputMode="numeric"
              value={search}
              maxLength={4}
              onChange={(e) => {
                find(e.target.value.replace(/\D/g, ""))
                setPage(0)
              }}
            />
          </label>
          <select
            value={filter}
            aria-label="Filter tokens"
            onChange={(e) => {
              setFilter(e.target.value)
              setPage(0)
              find("")
            }}
          >
            {["All", "Available", "Pending", "Confirmed"].map((s) => (
              <option key={s} value={s}>
                {s === "All" ? "All tokens" : labels(setup.mode, s)}
              </option>
            ))}
          </select>
          <span className="muted ml-auto">
            {list.length
              ? `${index * 100 + 1}–${Math.min(list.length, index * 100 + 100)} of ${list.length}`
              : ""}
          </span>
        </div>
        {!list.length && <p role="status">No matching tokens.</p>}
        <div className="tokens" aria-live="polite">
          {list.slice(index * 100, index * 100 + 100).map(({ n, status }) => {
            const booked = status !== "Available"
            const s = !booked && selected.includes(n) ? "Selected" : status
            const label = labels(setup.mode, s)
            return (
              <button
                key={n}
                aria-label={"Token " + n + ", " + label}
                aria-pressed={s === "Selected"}
                aria-describedby={hint === n ? "token-hint" : undefined}
                className={"token " + s + (search ? " match" : "")}
                disabled={!booked && (!open || busy)}
                aria-disabled={booked || undefined}
                onPointerEnter={(e) => {
                  if (e.pointerType !== "touch") setHint(n)
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType !== "touch") setHint(null)
                }}
                onFocus={(e) => {
                  if (e.currentTarget.matches(":focus-visible")) setHint(n)
                }}
                onBlur={() =>
                  setHint((current) => (current === n ? null : current))
                }
                onClick={() => {
                  if (booked) setHint(n)
                  else if (open && !busy) toggle(n)
                }}
              >
                {n}
                {s === "Pending" ? (
                  <Clock3 />
                ) : s !== "Available" ? (
                  <Check />
                ) : null}
                {hint === n && (
                  <TokenHint
                    booked={booked}
                    text={`Token #${n} (${booked ? "Booked - " : ""}${label})`}
                  />
                )}
              </button>
            )
          })}
        </div>
        <Pager
          page={index}
          count={count}
          set={(p) => {
            setPage(p)
            grid.current?.scrollIntoView()
          }}
        />
      </section>
      <form
        className={"panel summary" + (selected.length && open ? " pinned" : "")}
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          request.current ||= crypto.randomUUID()
          void send(
            "reserve",
            {
              campaign: c.id,
              version: c.version,
              numbers: selected,
              member_name: form.get("member_name"),
              consent: form.has("consent"),
              request_id: request.current,
            },
            (r) => router.push("/my-bookings#" + r.reference),
          )
        }}
      >
        <div className="row">
          <strong aria-live="polite">
            {selected.length} selected{selected.length ? " ·" : ""}
          </strong>
          <span className="selection">
            {selected.length ? selected.join(", ") : "Choose up to " + limit}
          </span>
          {selected.length > 0 && (
            <button
              type="button"
              className="plain"
              onClick={() => {
                choose([])
                request.current = ""
              }}
            >
              Clear
            </button>
          )}
        </div>
        <div className="fields">
          <label>
            Member name
            <input
              name="member_name"
              required
              autoComplete="name"
              maxLength={70}
              placeholder="Your name"
              onFocus={(e) => {
                const el = e.currentTarget
                setTimeout(() => el.scrollIntoView({ block: "center" }), 300)
              }}
            />
          </label>
          <button
            disabled={
              busy || !open || !selected.length || selected.length > limit
            }
          >
            {!open
              ? c.state === "PAUSED"
                ? "Bookings paused"
                : "Bookings closed"
              : busy
                ? "Booking…"
                : "Book tokens"}
            <ArrowRight />
          </button>
        </div>
        <label className="check">
          <input name="consent" type="checkbox" />
          Show my name if I win
        </label>
      </form>
    </div>
  )
}

export function Receipts() {
  const { data } = useApp()
  const groups = new Map<string, Entry[]>()
  for (const entry of data.entries)
    groups.set(entry.reference, [...(groups.get(entry.reference) || []), entry])
  return (
    <div className="stack narrow">
      <div className="row justify-between">
        <h1>My bookings</h1>
        <Link href="/booking">Back to tokens</Link>
      </div>
      {groups.size === 0 ? (
        <p className="panel">No bookings in this session.</p>
      ) : (
        [...groups].map(([ref, entries]) => (
          <Receipt key={ref} entries={entries} />
        ))
      )}
    </div>
  )
}
function Receipt({ entries }: { entries: Entry[] }) {
  const {
    data: { config },
    setup,
    now,
  } = useApp()
  const b = entries[0]
  const [fresh, setFresh] = useState(false)
  useEffect(() => {
    if (location.hash === "#" + b.reference) {
      const t = setTimeout(() => setFresh(true), 0)
      return () => clearTimeout(t)
    }
  }, [b.reference])
  const active = entries.filter((e) =>
    ["Pending", "Confirmed"].includes(e.status),
  )
  const message = [
    config.booking_text,
    "Booking: " + b.reference,
    "Item: " + b.item,
    "Member: " + b.member_name,
    "Mobile: " + b.phone,
    "Tokens: " + active.map((e) => e.number).join(", "),
    "Count: " + active.length,
    "Status: " +
      [...new Set(active.map((e) => labels(setup.mode, e.status)))].join(" / "),
  ].join("\n")
  const [opened, setOpened] = useState(false)
  return (
    <article className="panel stack" id={b.reference}>
      {fresh && <h2 role="status">Reservation saved</h2>}
      <div>
        <h2>{b.item}</h2>
        <p>
          {b.reference} · {date(b.created_at)}
        </p>
        <p>
          {b.member_name} · {b.phone}
        </p>
      </div>
      <div>
        {entries.map((e) => (
          <div key={e.id} className="row receiptRow">
            <strong>#{e.number}</strong>
            <StatusMark status={e.status} />
            {e.status === "Pending" && (
              <span
                className="muted"
                title={e.expires_at ? date(e.expires_at) : ""}
              >
                {timeLeft(e.expires_at, now)}
                {e.expires_at ? " · " + date(e.expires_at) : ""}
              </span>
            )}
          </div>
        ))}
      </div>
      {active.length > 0 && config.owner && (
        <>
          <p>
            Open WhatsApp and press Send to contact the organizer. Sending a
            message won’t change your status.
          </p>
          <div className="row">
            <a
              className="button"
              onClick={() => setOpened(true)}
              href={chat(config.owner, message)}
              target="_blank"
              rel="noreferrer"
            >
              {opened ? "Retry WhatsApp" : "Open WhatsApp"}
              <ArrowRight />
            </a>
            <Copy text={message} />
          </div>
        </>
      )}
    </article>
  )
}
export function Winners() {
  const {
    data: { results },
  } = useApp()
  return (
    <div className="stack narrow">
      <h1>Draw results</h1>
      {!results.length ? (
        <p className="panel">No winners announced yet.</p>
      ) : (
        <>
          <Winner r={results[0]} />
          {results.length > 1 && <h2>Previous winners</h2>}
          {results.slice(1).map((r) => (
            <Winner key={r.campaign_id} r={r} />
          ))}
        </>
      )}
    </div>
  )
}
export function Winner({ r }: { r: Result }) {
  return (
    <article className="panel winner">
      <img
        src={"/image/" + r.image_key}
        alt={r.name}
        decoding="async"
        fetchPriority="high"
      />
      <div>
        <h2>{r.name}</h2>
        <p>{date(r.created_at)}</p>
        <div className="number" aria-label={"Winning token " + r.number}>
          #{r.number}
        </div>
        <strong>{r.display_name}</strong>
        <p>Winning token · {r.candidate_count} eligible</p>
      </div>
    </article>
  )
}
