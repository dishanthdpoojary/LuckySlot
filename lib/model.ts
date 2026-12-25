export const siteName = "A2 Farms"
export const reportFilename = "a2-farms.csv"

export type Stage =
  "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "DRAWN" | "ARCHIVED"
export type Status =
  "Available" | "Pending" | "Confirmed" | "Cancelled" | "Expired"
export type Campaign = {
  id: string
  name: string
  description: string
  image_key: string
  token_count: number
  state: Stage
  draw_date: string | null
  version: number
}
export type Result = {
  campaign_id: string
  number: number
  display_name: string
  name: string
  image_key: string
  candidate_count: number
  created_at: string
}
export type Entry = {
  id: string
  booking_id: string
  number: number
  status: Status
  expires_at: string | null
  reference: string
  member_name: string
  phone: string
  created_at: string
  item: string
  revision: number
  booking_version: number
  reason: string | null
}
export type Config = {
  owner: string
  announcement: string
  countries: string[]
  minutes: number
  expiry: boolean
  limit_tokens: number
  limit_pending: number
  booking_text: string
  version: number
}
export type AdminSession = {
  id: string
  ip: string
  location: string
  os: string
  device_type: string
  browser: string
  created_at: string
  last_seen_at: string
  expires_at: string
  current: boolean
}
export type View = {
  hasPaymentPhone?: boolean
  config: Config
  campaign?: Campaign
  campaigns: Campaign[]
  results: Result[]
  entries: Entry[]
  statuses: Status[]
  members: number
  logs: { at: string; action: string; detail: string; actor: string }[]
  sessions: AdminSession[]
  serverTime: number
}
export type Mode = "MANUAL" | "FREE"
export type Setup = {
  mode: Mode
  local: boolean
  connected: boolean
  url: string
  key: string
  admin: boolean
  member: boolean
}
export const paused = "Bookings are temporarily closed. Please try again later."
export const labels = (mode: Mode, status: string) =>
  mode === "MANUAL"
    ? ({ Pending: "Unpaid", Confirmed: "Paid" } as Record<string, string>)[
        status
      ] || status
    : status
export const countryNames: Record<string, string> = {
  IN: "India (+91)",
  AE: "United Arab Emirates (+971)",
}
export function chat(phone: string, message = "") {
  const url = "https://wa.me/" + phone.replace(/^\+/, "")
  return message ? url + "?text=" + encodeURIComponent(message) : url
}
export function csv(rows: (string | number)[][]) {
  return rows
    .map((row) =>
      row
        .map((v) => {
          const s = String(v)
          return (
            '"' +
            (/^[\s\u200b]*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(s) ? "'" : "") +
            s.replaceAll('"', '""') +
            '"'
          )
        })
        .join(","),
    )
    .join("\r\n")
}
