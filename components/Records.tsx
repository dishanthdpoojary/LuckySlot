import { useState } from "react"
import { chat, labels, type Entry } from "@/lib/model"
import { useApp, Pager, StatusMark, date, timeLeft } from "./shared"
export default function Records() {
  const {
    data: { campaign, entries, config, statuses },
    setup,
    send,
    busy,
    path,
    notice,
    openDialog,
    now,
  } = useApp()
  const c = campaign!,
    member = path.endsWith("members"),
    pay = path.endsWith("payments")
  const [search, find] = useState(""),
    [filter, show] = useState(pay ? "Pending" : "All"),
    [page, set] = useState(0)
  const [selected, select] = useState<Entry[]>([]),
    [edit, setEdit] = useState<Entry | "new" | null>(null)
  const writable = ["OPEN", "PAUSED", "CLOSED"].includes(c.state)
  const target = { campaign: c.id, version: c.version }
  const pending = entries.filter((e) => e.status === "Pending")
  const q = search.trim().toLowerCase()
  const list = entries
    .filter(
      (e) =>
        (filter === "All" || e.status === filter) &&
        (!q ||
          (q.length <= 4 && /^\d+$/.test(q)
            ? e.number.toString() === q
            : e.member_name.toLowerCase().includes(q) ||
              e.phone.includes(q) ||
              e.reference.toLowerCase().includes(q))),
    )
    .sort((a, b) =>
      member
        ? a.phone.localeCompare(b.phone) || a.number - b.number
        : a.number - b.number,
    )
  const count = Math.ceil(list.length / 20),
    index = Math.max(0, Math.min(page, count - 1))
  const visible = list.slice(index * 20, index * 20 + 20)
  function change(
    action: "approve" | "cancel" | "clear" | "reverse" | "extend" | "move",
    rows: Entry[],
  ) {
    const count = rows.length + (rows.length === 1 ? " token" : " tokens")
    const [title, button] = {
      approve: ["Approve " + count + "?", "Approve"],
      cancel: ["Cancel " + count + "?", "Cancel " + count],
      clear: ["Release all " + count + "?", "Release all"],
      reverse: ["Reverse confirmation?", "Reverse"],
      extend: ["Extend by " + config.minutes + " minutes?", "Extend"],
      move: ["Move reservation?", "Move token"],
    }[action]
    const release = action === "cancel" || action === "clear"
    const description = release
      ? "The listed numbers will become available again."
      : action === "reverse"
        ? "The token will return to " + labels(setup.mode, "Pending") + "."
        : action === "move"
          ? "The original number will become available again."
          : ""
    openDialog({
      title,
      description: description ? c.name + " · " + description : c.name,
      tokens: rows.map((row) => row.number),
      action: button,
      danger: release || action === "reverse",
      field:
        action === "reverse"
          ? "reason"
          : action === "move"
            ? "move"
            : undefined,
      onConfirm: (value) =>
        send(
          "admin-command",
          {
            ...target,
            op: "change",
            action,
            rows: rows.map(({ id, revision, booking_version }) => ({
              id,
              revision,
              booking_version,
            })),
            to: action === "move" ? Number(value) : undefined,
            reason: action === "reverse" ? value : undefined,
          },
          () => {
            select([])
            notice("Updated " + count + ".")
          },
        ),
    })
  }
  const active = selected.filter((s) =>
    pending.some(
      (e) =>
        s.id === e.id &&
        s.revision === e.revision &&
        s.booking_version === e.booking_version,
    ),
  )
  return (
    <>
      <div className="row justify-between">
        <h1>{member ? "Members" : pay ? "Confirmations" : "Bookings"}</h1>
        {c.state === "OPEN" && (
          <button onClick={() => setEdit("new")}>Assign tokens</button>
        )}
      </div>
      {edit && (
        <form
          className="panel stack"
          key={edit === "new" ? "new" : edit.id}
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            const params =
              edit === "new"
                ? {
                    op: "reserve",
                    numbers: String(form.get("numbers"))
                      .split(/[,\s]+/)
                      .filter(Boolean)
                      .map(Number),
                    request_id: crypto.randomUUID(),
                  }
                : {
                    op: "edit",
                    booking: edit.booking_id,
                    booking_version: edit.booking_version,
                  }
            void send(
              "admin-command",
              {
                ...target,
                ...params,
                member_name: form.get("member_name"),
                phone: form.get("phone"),
              },
              () => {
                setEdit(null)
                notice("Booking saved.")
              },
            )
          }}
        >
          <h2>
            {edit === "new" ? "New assignment" : "Edit " + edit.reference}
          </h2>
          <div className="fields">
            <label>
              Member name
              <input
                required
                maxLength={70}
                name="member_name"
                defaultValue={edit === "new" ? "" : edit.member_name}
              />
            </label>
            <label>
              WhatsApp (+91 or +971)
              <input
                type="tel"
                name="phone"
                required
                pattern="\+.*"
                defaultValue={edit === "new" ? "" : edit.phone}
              />
            </label>
          </div>
          {edit === "new" ? (
            <label>
              Token numbers, separated by commas
              <input required name="numbers" maxLength={600} list="free" />
              <datalist id="free">
                {statuses.map((s, i) =>
                  s === "Available" ? <option key={i} value={i + 1} /> : null,
                )}
              </datalist>
            </label>
          ) : (
            <p>Changes affect this booking and reset winner name consent.</p>
          )}
          <div className="row">
            <button disabled={busy}>Save booking</button>
            <button
              type="button"
              className="plain"
              onClick={() => setEdit(null)}
            >
              Dismiss
            </button>
          </div>
        </form>
      )}
      <div className="panel stack records">
        <div className="tools">
          <input
            aria-label="Search bookings"
            type="search"
            placeholder="Token, name, mobile or reference"
            value={search}
            onChange={(e) => {
              find(e.target.value)
              set(0)
            }}
          />
          <select
            aria-label="Status"
            value={filter}
            onChange={(e) => {
              show(e.target.value)
              set(0)
            }}
          >
            {["All", "Pending", "Confirmed", "Expired", "Cancelled"].map(
              (s) => (
                <option key={s} value={s}>
                  {labels(setup.mode, s)}
                </option>
              ),
            )}
          </select>
        </div>
        {writable && pending.length > 0 && (
          <div className="row">
            <button
              className="plain"
              onClick={() =>
                select([
                  ...active.filter((e) => !visible.some((v) => v.id === e.id)),
                  ...visible.filter((e) => e.status === "Pending"),
                ])
              }
            >
              Select page
            </button>
            {active.length > 0 && (
              <>
                <button
                  disabled={busy}
                  onClick={() => change("approve", active)}
                >
                  Approve {active.length}
                </button>
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() => change("cancel", active)}
                >
                  Cancel {active.length}
                </button>
                <button className="plain" onClick={() => select([])}>
                  Deselect
                </button>
              </>
            )}
            <button
              className="danger ml-auto"
              disabled={busy}
              onClick={() => change("clear", pending)}
            >
              Clear all {labels(setup.mode, "Pending").toLowerCase()} (
              {pending.length})
            </button>
          </div>
        )}
        {list.length ? (
          <table>
            <thead>
              <tr>
                <th>Token</th>
                <th>Member</th>
                <th>Booking</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((e) => (
                <tr key={e.id}>
                  <td>
                    <label className="check">
                      {writable && e.status === "Pending" && (
                        <input
                          type="checkbox"
                          aria-label={"Select " + e.number}
                          checked={active.some((r) => r.id === e.id)}
                          onChange={(ev) =>
                            select(
                              ev.target.checked
                                ? [...active, e]
                                : active.filter((r) => r.id !== e.id),
                            )
                          }
                        />
                      )}
                      <strong>#{e.number}</strong>
                    </label>
                  </td>
                  <td>
                    {e.member_name}
                    <a
                      className="flex items-center min-h-11"
                      target="_blank"
                      rel="noreferrer"
                      href={chat(e.phone)}
                    >
                      {e.phone}
                    </a>
                  </td>
                  <td>
                    {e.reference}
                    <small>{date(e.created_at)}</small>
                  </td>
                  <td>
                    <StatusMark status={e.status} />
                    {e.status === "Pending" && (
                      <small>
                        {timeLeft(e.expires_at, now)}
                        {e.expires_at && " · " + date(e.expires_at)}
                      </small>
                    )}
                    {e.reason && <small>{e.reason}</small>}
                  </td>
                  <td>
                    <div className="actions">
                      {writable && e.status === "Pending" && (
                        <>
                          <button
                            disabled={busy}
                            onClick={() => change("approve", [e])}
                          >
                            Approve
                          </button>
                          <button
                            className="danger"
                            disabled={busy}
                            onClick={() => change("cancel", [e])}
                          >
                            Cancel
                          </button>
                          {e.expires_at && (
                            <button
                              className="plain"
                              disabled={busy}
                              onClick={() => change("extend", [e])}
                            >
                              Extend
                            </button>
                          )}
                          {c.state === "OPEN" && (
                            <button
                              className="plain"
                              disabled={busy}
                              onClick={() => change("move", [e])}
                            >
                              Move
                            </button>
                          )}
                        </>
                      )}
                      {writable && e.status === "Confirmed" && (
                        <button
                          className="danger"
                          disabled={busy}
                          onClick={() => change("reverse", [e])}
                        >
                          Reverse
                        </button>
                      )}
                      {writable && (
                        <button
                          className="plain"
                          onClick={() => {
                            setEdit(e)
                            window.scrollTo(0, 0)
                          }}
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>No matching bookings.</p>
        )}
        <Pager count={count} page={index} set={set} />
      </div>
    </>
  )
}
