import { createContext, useContext, useState } from "react"
import type { DialogOptions } from "./ActionDialog"
import {
  Check,
  Clock3,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
} from "lucide-react"
import {
  labels,
  type View,
  type Setup,
  type Campaign,
  type Status,
} from "@/lib/model"

export type Payload = object | FormData
export type Context = {
  data: View
  setup: Setup
  path: string
  busy: boolean
  now: number
  selectCampaign: (id: string) => void
  notice: (text: string) => void
  openDialog: (options: DialogOptions) => void
  send: (
    route: string,
    body: Payload,
    success?: (result: {
      reference: string
      id: string
      paymentPhone?: string
      current?: boolean
      count?: number
    }) => void,
  ) => Promise<void>
}
export const App = createContext<Context | null>(null)
export const useApp = () => useContext(App)!
export const date = (value: string) =>
  new Date(value)
    .toLocaleString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .replace(
      /\s(am|pm)$/i,
      (_, period: string) => "\u00a0" + period.toUpperCase(),
    )
export const title = (s: string) => s.charAt(0) + s.slice(1).toLowerCase()
export function timeLeft(value: string | null, now: number) {
  if (!value) return "No expiry"
  const n = Math.ceil((Date.parse(value) - now) / 60000)
  return n > 0 ? n + " min left" : "Checking expiry…"
}
export function Password({ name = "passcode", label = "Passcode" }) {
  const [show, toggle] = useState(false)
  return (
    <label>
      {label}
      <span className="relative block">
        <input
          required
          minLength={14}
          maxLength={128}
          name={name}
          type={show ? "text" : "password"}
          autoComplete={name === "next" ? "new-password" : "current-password"}
          className="pr-12"
        />
        <button
          type="button"
          className="plain absolute right-0 top-0"
          aria-label={show ? "Hide passcode" : "Show passcode"}
          onClick={() => toggle(!show)}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
      </span>
    </label>
  )
}
export function StatusMark({ status }: { status: string }) {
  const { setup } = useApp()
  return (
    <span className="mark">
      <span className={"swatch " + status}>
        {status === "Confirmed" || status === "Selected" ? (
          <Check />
        ) : status === "Pending" ? (
          <Clock3 />
        ) : null}
      </span>
      {labels(setup.mode, status)}
    </span>
  )
}
export function Pager({
  page,
  count,
  set,
}: {
  page: number
  count: number
  set: (n: number) => void
}) {
  if (count <= 1) return null
  return (
    <nav className="row justify-center" aria-label="Pages">
      <button
        className="secondary"
        disabled={!page}
        onClick={() => set(page - 1)}
        aria-label="Previous page"
      >
        <ChevronLeft />
      </button>
      Page {page + 1} of {count}
      <button
        className="secondary"
        disabled={page + 1 >= count}
        onClick={() => set(page + 1)}
        aria-label="Next page"
      >
        <ChevronRight />
      </button>
    </nav>
  )
}
export function Item({ c }: { c: Campaign }) {
  return (
    <div className="item">
      <img
        src={"/image/" + c.image_key}
        alt={c.name}
        decoding="async"
        fetchPriority="high"
      />
      <div>
        <div className="row">
          <h2>{c.name}</h2>
          <span className="state">{title(c.state)}</span>
        </div>
        {c.description && <p>{c.description}</p>}
        {c.draw_date && <p>Draw date · {c.draw_date.slice(0, 10)}</p>}
      </div>
    </div>
  )
}
export function Stats({ admin = false }: { admin?: boolean }) {
  const {
    setup,
    data: { statuses, members },
  } = useApp()
  return (
    <dl className="stats">
      {[
        "Total",
        "Available",
        "Pending",
        "Confirmed",
        ...(admin ? ["Members"] : []),
      ].map((k) => (
        <div key={k}>
          <dt>{labels(setup.mode, k)}</dt>
          <dd>
            {k === "Total"
              ? statuses.length
              : k === "Members"
                ? members
                : statuses.filter((s) => s === (k as Status)).length}
          </dd>
        </div>
      ))}
    </dl>
  )
}
export function Picker() {
  const { data, selectCampaign } = useApp()
  return data.campaigns.length ? (
    <label className="picker">
      Campaign
      <select
        value={data.campaign?.id || ""}
        onChange={(e) => selectCampaign(e.target.value)}
      >
        <option value="" disabled>
          Select a campaign
        </option>
        {data.campaigns.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      {data.campaign && (
        <small>
          {title(data.campaign.state)} · {data.campaign.token_count} tokens
        </small>
      )}
    </label>
  ) : (
    <p>No campaigns yet.</p>
  )
}
export function Copy({
  text,
  label = "Copy message",
}: {
  text: string
  label?: string
}) {
  const { notice, openDialog } = useApp()
  return (
    <button
      className="secondary"
      type="button"
      disabled={!text}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          notice("Copied to clipboard.")
        } catch {
          openDialog({
            title: "Copy text",
            description:
              "Automatic copying is unavailable. Select the text and copy it manually.",
            copyText: text,
          })
        }
      }}
    >
      {label}
    </button>
  )
}
