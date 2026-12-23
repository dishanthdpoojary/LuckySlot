import Link from "next/link"
import { useState } from "react"
import { Monitor, Plus, Smartphone, Tablet, Upload } from "lucide-react"
import {
  labels,
  countryNames,
  type AdminSession,
  type Campaign,
} from "@/lib/model"
import {
  Item,
  Stats,
  Picker,
  Copy,
  Password,
  useApp,
  date,
  Pager,
} from "./shared"
import { Winner, Winners } from "./Member"
import Records from "./Records"

export default function Admin({ createNew = false }: { createNew?: boolean }) {
  const { path, data } = useApp()
  const key = path.split("/")[1]
  const sections = [
    { campaigns: "Campaigns", draw: "Automatic draw" },
    { bookings: "Bookings", payments: "Confirmations", members: "Members" },
    { settings: "Settings", activity: "Activity", sessions: "Active sessions" },
  ]
  const links = sections.find((g) => key in g)
  return (
    <div className="stack">
      {links && (
        <nav className="tabs">
          {Object.entries(links).map(([k, label]) => (
            <Link
              aria-current={k === key ? "page" : undefined}
              key={k}
              href={"/admin/" + k}
            >
              {label}
            </Link>
          ))}
        </nav>
      )}
      {key === "dashboard" ? (
        <Overview />
      ) : key === "campaigns" ? (
        <Campaigns key={createNew ? "new" : "list"} createNew={createNew} />
      ) : key === "draw" ? (
        <Draw />
      ) : key === "settings" ? (
        <Preferences />
      ) : key === "activity" ? (
        <Activity />
      ) : key === "sessions" ? (
        <ActiveSessions />
      ) : key === "results" ? (
        <Winners />
      ) : key === "reports" ? (
        <Reports />
      ) : (
        <>
          <Picker />
          {data.campaign && <Records key={data.campaign.id} />}
        </>
      )}
    </div>
  )
}
function Controls({ c }: { c: Campaign }) {
  const { send, busy, openDialog } = useApp()
  const actions: Record<string, string> = {
    OPEN: c.state === "DRAFT" ? "Publish" : "Resume",
    PAUSED: "Pause bookings",
    CLOSED: "Close bookings",
    ARCHIVED: "Archive",
    DELETE: "Delete draft",
  }
  const states = {
    DRAFT: ["OPEN", "DELETE"],
    OPEN: ["PAUSED", "CLOSED"],
    PAUSED: ["OPEN", "CLOSED"],
    CLOSED: ["ARCHIVED"],
    DRAWN: ["ARCHIVED"],
    ARCHIVED: [],
  }
  return (
    <div className="row">
      {states[c.state].map((next) => (
        <button
          className={
            next === "DELETE" || next === "CLOSED" ? "danger" : "secondary"
          }
          disabled={busy}
          key={next}
          onClick={() =>
            openDialog({
              title: actions[next] + "?",
              description:
                c.name +
                (next === "CLOSED"
                  ? " will stop accepting new bookings permanently."
                  : next === "DELETE"
                    ? " will be permanently deleted."
                    : ""),
              action: actions[next],
              danger: next === "DELETE" || next === "CLOSED",
              onConfirm: () =>
                send("admin-command", {
                  op: "state",
                  campaign: c.id,
                  version: c.version,
                  next,
                }),
            })
          }
        >
          {actions[next]}
        </button>
      ))}
      {c.state === "CLOSED" && (
        <Link className="button" href="/admin/draw">
          Automatic draw
        </Link>
      )}
    </div>
  )
}
function Overview() {
  const {
    data: { campaign: c, entries, statuses },
  } = useApp()
  const booked = statuses.filter((s) => s !== "Available").length
  return (
    <>
      <div className="row justify-between">
        <h1>Overview</h1>
        <Link href="/admin/campaigns?new=1" className="button">
          <Plus />
          Create item
        </Link>
      </div>
      {c ? (
        <>
          <section className="panel stack">
            <Item c={c} />
            <Stats admin />
            <div>
              <p>
                {booked} of {c.token_count} booked
              </p>
              <progress max={c.token_count} value={booked} />
            </div>
            <Controls c={c} />
          </section>
          <div className="row">
            <Link href="/admin/payments">Review pending bookings</Link>
            <Link href="/admin/draw">Automatic draw</Link>
          </div>
          <h2>Recent bookings</h2>
          <div className="panel">
            {entries.length ? (
              [...new Map(entries.map((e) => [e.reference, e])).values()]
                .slice(0, 5)
                .map((e) => (
                  <div className="row receiptRow" key={e.reference}>
                    <strong>{e.reference}</strong>
                    {e.member_name}
                    <span className="muted ml-auto">{date(e.created_at)}</span>
                  </div>
                ))
            ) : (
              <p>No reservations yet.</p>
            )}
          </div>
        </>
      ) : (
        <p className="panel">
          No current campaign. <Link href="/admin/campaigns">Manage draws</Link>
        </p>
      )}
    </>
  )
}
function Campaigns({ createNew }: { createNew: boolean }) {
  const { data } = useApp()
  const [edit, set] = useState<Campaign | "new" | null>(createNew ? "new" : null)
  if (edit)
    return (
      <CampaignForm
        c={edit === "new" ? undefined : edit}
        close={() => set(null)}
      />
    )
  return (
    <>
      <div className="row justify-between">
        <h1>Campaigns</h1>
        <button onClick={() => set("new")}>
          <Plus />
          Create item
        </button>
      </div>
      {!data.campaigns.length && (
        <p className="panel">Create a draft to start your first draw.</p>
      )}
      {data.campaigns.map((c) => (
        <section key={c.id} className="panel stack">
          <Item c={c} />
          <div className="row">
            <span>{c.token_count} tokens</span>
            {!["ARCHIVED", "DRAWN"].includes(c.state) && (
              <button className="plain" onClick={() => set(c)}>
                Edit
              </button>
            )}
            <Controls c={c} />
          </div>
        </section>
      ))}
    </>
  )
}
async function prepareImage(file: File) {
  if (
    !["image/png", "image/webp", "image/jpeg"].includes(file.type) ||
    file.size > 5242880
  )
    throw Error("Choose a JPG, PNG or WebP up to 5 MB.")
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const sig = String.fromCharCode(...bytes)
  if (!(
    (file.type === "image/jpeg" &&
      bytes[0] === 255 &&
      bytes[1] === 216 &&
      bytes[2] === 255) ||
    (file.type === "image/png" && sig.startsWith("\x89PNG\r\n\x1a\n")) ||
    (file.type === "image/webp" &&
      sig.startsWith("RIFF") &&
      sig.slice(8) === "WEBP")
  ))
    throw Error("Invalid image format.")
  const bitmap = await createImageBitmap(file)
  try {
    if (bitmap.width * bitmap.height > 50000000)
      throw Error("Choose a smaller image.")
    if (file.size < 4000000) return file
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height)),
      canvas = document.createElement("canvas")
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas
      .getContext("2d")!
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.85),
    )
    if (!blob) throw Error("Unable to resize image.")
    return new File([blob], "item.webp", { type: blob.type })
  } finally {
    bitmap.close()
  }
}
function CampaignForm({ c, close }: { c?: Campaign; close: () => void }) {
  const { busy, send, notice } = useApp()
  const [image, setImage] = useState<File>(),
    [preview, show] = useState(""),
    [processing, process] = useState(false)
  const draft = !c || c.state === "DRAFT"
  return (
    <>
      <h1>{c ? "Edit item" : "Create item"}</h1>
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget),
            payload = new FormData()
          const publish =
            (e.nativeEvent as SubmitEvent).submitter?.id === "publish"
          payload.set(
            "data",
            JSON.stringify({
              ...Object.fromEntries(form),
              id: c?.id,
              version: c?.version,
              draw_date: form.get("draw_date") || null,
              token_count: Number(form.get("token_count")),
              publish,
            }),
          )
          if (image) payload.set("image", image)
          void send("admin-save", payload, () => {
            notice(publish ? "Published." : "Item saved.")
            close()
          })
        }}
      >
        <label>
          Item name
          <input required maxLength={100} name="name" defaultValue={c?.name} />
        </label>
        <label>
          Item image
          <span className="upload">
            {preview || c ? (
              <img
                src={preview || "/image/" + c?.image_key}
                alt="Item preview"
              />
            ) : (
              <Upload />
            )}
            <span>
              {processing
                ? "Preparing…"
                : preview || c
                  ? "Replace image"
                  : "Choose image"}
              <small>JPG, PNG or WebP · Up to 5 MB</small>
            </span>
            <input
              aria-label="Item image"
              type="file"
              required={!c}
              accept="image/jpeg,image/png,image/webp"
              disabled={processing}
              onChange={async (e) => {
                const input = e.target,
                  f = input.files?.[0]
                if (!f) return
                process(true)
                try {
                  const optimized = await prepareImage(f)
                  setImage(optimized)
                  URL.revokeObjectURL(preview)
                  show(URL.createObjectURL(optimized))
                } catch {
                  notice("Choose a valid JPG, PNG or WebP up to 5 MB.")
                  input.value = ""
                  setImage(undefined)
                  show("")
                } finally {
                  process(false)
                }
              }}
            />
          </span>
        </label>
        <label>
          Description (optional)
          <textarea
            maxLength={600}
            name="description"
            defaultValue={c?.description}
          />
        </label>
        <div className="fields">
          <label>
            Token count
            <input
              type="number"
              required
              min="1"
              max="2000"
              name="token_count"
              defaultValue={c?.token_count || 100}
            />
          </label>
          <label>
            Draw date (optional)
            <input
              type="date"
              name="draw_date"
              defaultValue={c?.draw_date?.slice(0, 10)}
            />
          </label>
        </div>
        <div className="row">
          <button disabled={busy || processing} id={draft ? "publish" : "save"}>
            {draft ? "Publish" : "Save changes"}
          </button>
          {draft && (
            <button className="secondary" disabled={busy || processing}>
              Save draft
            </button>
          )}
          <button className="plain" type="button" onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    </>
  )
}
function Draw() {
  const {
    data: { campaign: c, results, statuses },
    openDialog,
    send,
    busy,
    notice,
  } = useApp()
  const result = results.find((r) => r.campaign_id === c?.id)
  const eligible = statuses.filter((s) => s === "Confirmed").length
  const ready =
    c?.state === "CLOSED" && eligible > 0 && !statuses.includes("Pending")
  return (
    <>
      <h1>Automatic draw</h1>
      {result ? (
        <Winner r={result} />
      ) : !c ? (
        <p>No active campaign.</p>
      ) : (
        <section className="panel stack">
          <Item c={c} />
          <Stats />
          <h2>{eligible} eligible tokens</h2>
          {c.state !== "CLOSED" && <Controls c={c} />}
          {!ready ? (
            <p>
              Close bookings, confirm at least one token and{" "}
              <Link href="/admin/payments">resolve all pending reservations</Link>.
            </p>
          ) : (
            <p>
              Each eligible token has an equal chance. This result is permanent.
            </p>
          )}
          <button
            disabled={!ready || busy}
            onClick={() =>
              openDialog({
                title: "Finalize the draw?",
                description:
                  "The winner of " +
                  c.name +
                  " will be published immediately. This cannot be undone.",
                action: "Draw and publish",
                onConfirm: () =>
                  send(
                    "admin-command",
                    { op: "draw", campaign: c.id, version: c.version },
                    () => notice("Result published."),
                  ),
              })
            }
          >
            Start Random Draw
          </button>
        </section>
      )}
    </>
  )
}
function Reports() {
  const {
    setup,
    data: { campaign: c, statuses, entries },
    send,
    busy,
    notice,
  } = useApp()
  return (
    <>
      <h1>Reports</h1>
      <Picker />
      {c && (
        <>
          <div className="panel stack">
            <Stats admin />
            {["All", "Pending", "Confirmed"].map((s) => (
              <Copy
                key={s}
                label={
                  "Copy " +
                  (s === "All"
                    ? "complete"
                    : labels(setup.mode, s).toLowerCase()) +
                  " list"
                }
                text={statuses
                  .map((status, i) => ({ status, n: i + 1 }))
                  .filter((t) => s === "All" || t.status === s)
                  .map((t) => t.n + " · " + labels(setup.mode, t.status))
                  .join("\n")}
              />
            ))}
            <p>
              {entries.filter((e) => e.status === "Cancelled").length} cancelled
              · {entries.filter((e) => e.status === "Expired").length} expired.
              Export includes member contact details and history.
            </p>
            <button
              disabled={busy}
              onClick={() =>
                send("admin-export", { campaign: c.id }, () =>
                  notice("Report exported."),
                )
              }
            >
              Export CSV
            </button>
          </div>
        </>
      )}
    </>
  )
}
function PaymentContact() {
  const { busy, send } = useApp()
  const [number, setNumber] = useState<string>()
  return (
    <section className="panel stack">
      <h2>Private payment number</h2>
      <p>Only the administrator can view this number.</p>
      <div className="row">
        {number && <strong aria-live="polite">{number}</strong>}
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => {
            if (number) setNumber(undefined)
            else
              void send("admin-payment-contact", {}, (result) =>
                setNumber(result.paymentPhone),
              )
          }}
        >
          {number ? "Hide number" : "Show payment number"}
        </button>
      </div>
    </section>
  )
}
function SessionIcon({ type }: { type: string }) {
  if (type === "Mobile phone") return <Smartphone aria-hidden="true" />
  if (type === "Tablet") return <Tablet aria-hidden="true" />
  return <Monitor aria-hidden="true" />
}
function ActiveSessions() {
  const {
    data: { sessions },
    busy,
    send,
    openDialog,
    notice,
  } = useApp()
  const full = sessions.length >= 2
  const revoke = (s: AdminSession) =>
    openDialog({
      title: s.current ? "Log out this device?" : "Log out device?",
      description: [
        (s.os || "Unknown OS") + " · " + (s.device_type || "Laptop / PC"),
        s.ip || "Unknown IP",
        s.location || "Unknown location",
      ].join(" · "),
      action: s.current ? "Log out" : "Log out device",
      danger: true,
      onConfirm: () =>
        void send("admin-revoke-session", { id: s.id }, (result) => {
          if (result.current) location.assign("/admin/login")
          else notice("Device logged out.")
        }),
    })
  return (
    <>
      <h1>Active sessions</h1>
      <section className="panel stack">
        <div className="row justify-between">
          <p>Maximum 2 devices can stay signed in at one time.</p>
          <span className={"session-count" + (full ? " full" : "")}>
            {sessions.length} of 2 devices
          </span>
        </div>
      {sessions.length ? (
        <div className="session-list">
          {sessions.map((s) => (
            <article className="session-row" key={s.id}>
              <span className="session-icon">
                <SessionIcon type={s.device_type} />
              </span>
              <div className="session-info">
                <div className="row" style={{ gap: 8 }}>
                  <strong>
                    {s.os || "Unknown OS"} · {s.device_type || "Laptop / PC"}
                  </strong>
                  {s.browser && <span className="muted">{s.browser}</span>}
                  {s.current && <span className="session-badge">This device</span>}
                </div>
                <p>
                  IP: {s.ip || "Unknown"} · Location:{" "}
                  {s.location || "Unknown location"}
                </p>
                <small>
                  Signed in {date(s.created_at)} · Last active{" "}
                  {date(s.last_seen_at)}
                </small>
              </div>
              <button
                type="button"
                className="danger session-btn"
                disabled={busy}
                onClick={() => revoke(s)}
              >
                Log out device
              </button>
            </article>
          ))}
        </div>
      ) : (
        <p>No active sessions found.</p>
      )}
      {sessions.length > 1 && (
        <div>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() =>
              openDialog({
                title: "Log out other devices?",
                description:
                  "All other signed-in admin devices will be logged out immediately.",
                action: "Log out others",
                danger: true,
                onConfirm: () =>
                  void send("admin-revoke-session", { others: true }, () =>
                    notice("Other devices logged out."),
                  ),
              })
            }
          >
            Log out other devices
          </button>
        </div>
      )}
      </section>
    </>
  )
}
function Preferences() {
  const {
    data: { config: s, hasPaymentPhone },
    busy,
    send,
    notice,
  } = useApp()
  return (
    <>
      <h1>Settings</h1>
      <form
        className="panel stack"
        key={s.version}
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          void send("admin-settings", {
            ...Object.fromEntries(f),
            version: s.version,
            minutes: Number(f.get("minutes")),
            limit_tokens: Number(f.get("limit_tokens")),
            limit_pending: Number(f.get("limit_pending")),
            expiry: f.has("expiry"),
            countries: f.getAll("countries"),
          })
        }}
      >
        <label>
          Public organizer WhatsApp number
          <input
            type="tel"
            required
            name="owner"
            placeholder="+91 or international format"
            defaultValue={s.owner}
          />
        </label>
        <fieldset>
          <legend>Member countries</legend>
          <div className="row">
            {Object.entries(countryNames).map(([k, v]) => (
              <label className="check" key={k}>
                <input
                  type="checkbox"
                  name="countries"
                  defaultChecked={s.countries.includes(k)}
                  value={k}
                />
                {v}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="fields">
          <label>
            Tokens per booking
            <input
              name="limit_tokens"
              required
              type="number"
              defaultValue={s.limit_tokens}
              min="1"
              max="100"
            />
          </label>
          <label>
            Pending bookings per session
            <input
              required
              type="number"
              name="limit_pending"
              defaultValue={s.limit_pending}
              min="1"
              max="100"
            />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" defaultChecked={s.expiry} name="expiry" />
          Auto-expire new reservations
        </label>
        <label>
          Reservation and extension minutes
          <input
            required
            type="number"
            min="1"
            max="10080"
            name="minutes"
            defaultValue={s.minutes}
          />
        </label>
        <label>
          Member announcement
          <textarea
            name="announcement"
            maxLength={300}
            defaultValue={s.announcement}
          />
        </label>
        <label>
          Booking message
          <textarea
            name="booking_text"
            maxLength={300}
            defaultValue={s.booking_text}
          />
        </label>
        <button disabled={busy}>Save settings</button>
      </form>
      {hasPaymentPhone && <PaymentContact />}
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget
          void send(
            "admin-password",
            Object.fromEntries(new FormData(form)),
            () => {
              form.reset()
              notice("Passcode updated. Other sessions revoked.")
            },
          )
        }}
      >
        <h2>Change passcode</h2>
        <Password label="Current passcode" />
        <Password name="next" label="New passcode (14–128 characters)" />
        <button className="secondary" disabled={busy}>
          Update passcode
        </button>
      </form>
    </>
  )
}
function Activity() {
  const {
    data: { logs },
    setup,
  } = useApp()
  const [page, set] = useState(0)
  return (
    <>
      <h1>Activity</h1>
      <div className="panel">
        {logs.length ? (
          logs.slice(page * 25, page * 25 + 25).map((l, i) => (
            <div className="log" key={i}>
              <strong>
                {l.action.replace(/Pending|Confirmed/g, (s) =>
                  labels(setup.mode, s),
                )}
              </strong>
              <p>
                {date(l.at)} · {l.actor}
              </p>
              <small>{l.detail}</small>
            </div>
          ))
        ) : (
          <p>No activity yet.</p>
        )}
      </div>
      <Pager page={page} set={set} count={Math.ceil(logs.length / 25)} />
    </>
  )
}
