"use client"
import Link from "next/link"
import { useEffect, useState, useCallback, useRef } from "react"
import {
  Menu,
  X,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  LogOut,
  LayoutDashboard,
  CalendarDays,
  ClipboardList,
  Trophy,
  FileDown,
  Settings,
  MonitorSmartphone,
  Grid3x3,
  ReceiptText,
  ShieldCheck,
  MessageCircle,
  MoreHorizontal,
} from "lucide-react"
import monogram from "@/images/a2-monogram.svg"
import { chat, countryNames, reportFilename, siteName, type Setup, type View } from "@/lib/model"
import { App, Password, useApp, type Context, type Payload } from "./shared"
import { Booking, Receipts, Winners } from "./Member"
import Admin from "./Admin"
import { ActionDialog, type DialogOptions } from "./ActionDialog"

async function request(route: string, body: Payload = {}) {
  const form = body instanceof FormData
  const response = await fetch("/api/" + route, {
    method: "POST",
    headers: {
      "x-luckyslot": "1",
      ...(!form ? { "content-type": "application/json" } : {}),
    },
    body: form ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  })
  if (
    response.status === 401 &&
    route !== "admin-login" &&
    route !== "admin-password"
  )
    location.replace(route.startsWith("admin-") ? "/admin/login" : "/")
  if (response.ok && route === "admin-export") {
    const a = document.createElement("a")
    a.href = URL.createObjectURL(await response.blob())
    a.download = reportFilename
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    return {}
  }
  const result = await response
    .json()
    .catch(() => ({ error: "Service unavailable. Retry shortly." }))
  if (!response.ok || result.error) throw Error(result.error)
  return result
}
const links = [
  ["dashboard", "Overview", LayoutDashboard],
  ["campaigns", "Draws", CalendarDays],
  ["bookings", "Bookings", ClipboardList],
  ["results", "Results", Trophy],
  ["reports", "Reports", FileDown],
  ["settings", "Settings", Settings],
] as const
const adminTabs = [
  ["dashboard", "Overview", LayoutDashboard],
  ["campaigns", "Draws", CalendarDays],
  ["bookings", "Bookings", ClipboardList],
  ["results", "Results", Trophy],
] as const
function Brand({ admin, compact = false }: { admin: boolean; compact?: boolean }) {
  return (
    <Link className="brand" href={admin ? "/admin/dashboard" : "/"}>
      <img
        src={monogram.src}
        width={compact ? 28 : 34}
        height={compact ? 28 : 34}
        alt=""
      />
      {siteName}
    </Link>
  )
}
export default function Portal({
  path,
  setup,
  initialData,
  createNew = false,
}: {
  path: string
  setup: Setup
  initialData?: View
  createNew?: boolean
}) {
  const admin = path.startsWith("admin/") && path !== "admin/login"
  const live = admin || ["booking", "my-bookings", "results"].includes(path)
  const [data, setData] = useState<View | undefined>(initialData),
    [prevPath, setPrevPath] = useState(path),
    [busy, setBusy] = useState(false),
    [campaign, selectCampaign] = useState(""),
    [message, notice] = useState(""),
    [offline, setOffline] = useState(false),
    [sync, syncState] = useState(false),
    [now, setNow] = useState(initialData?.serverTime ?? 0)
  if (prevPath !== path) {
    setPrevPath(path)
    if (initialData) {
      setData(initialData)
      setNow(initialData.serverTime)
      setOffline(false)
      selectCampaign("")
    }
  }
  const drawer = useRef<HTMLDialogElement>(null)
  const [dialog, openDialog] = useState<DialogOptions | null>(null)
  const seq = useRef(0)
  const loadedFromSsr = useRef(Boolean(initialData))
  const refresh = useCallback(async () => {
    if (!setup.connected) return
    const n = ++seq.current
    try {
      const view = await request(
        admin ? "admin-view" : path === "my-bookings" ? "own" : "view",
        campaign ? { campaign } : {},
      )
      if (n === seq.current) {
        setData(view)
        setOffline(false)
        setNow(view.serverTime)
      }
    } catch {
      if (n === seq.current) setOffline(true)
    }
  }, [admin, campaign, path, setup.connected])
  useEffect(() => {
    loadedFromSsr.current = Boolean(initialData)
  }, [initialData, path])
  useEffect(() => {
    const update = () => {
      if (!document.hidden) void refresh()
    }
    let later: ReturnType<typeof setTimeout>
    const queue = () => {
      clearTimeout(later)
      later = setTimeout(update, 200)
    }
    if (!loadedFromSsr.current || campaign) void refresh()
    const timer = live
      ? setInterval(update, setup.local ? 3000 : 15000)
      : undefined
    const clock = live ? setInterval(() => setNow((n) => n + 10000), 10000) : undefined
    const disconnected = () => setOffline(true)
    window.addEventListener("offline", disconnected)
    window.addEventListener("online", update)
    window.addEventListener("focus", update)
    document.addEventListener("visibilitychange", update)
    let disposed = false,
      subscribedOnce = false,
      close: undefined | (() => void)
    if (live && setup.key && setup.url)
      void import("@supabase/supabase-js").then(({ createClient }) => {
        if (disposed) return
        const client = createClient(setup.url, setup.key, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        })
        const channel = client.channel("availability")
        for (const table of ["public_token_state", "campaign_state"])
          channel.on(
            "postgres_changes",
            { event: "*", schema: "public", table },
            queue,
          )
        channel.subscribe((s) => {
          syncState(s !== "SUBSCRIBED")
          if (s === "SUBSCRIBED") {
            if (subscribedOnce || !loadedFromSsr.current) queue()
            subscribedOnce = true
          }
        })
        close = () => {
          void client.removeChannel(channel)
        }
      })
    return () => {
      disposed = true
      close?.()
      clearTimeout(later)
      if (timer) clearInterval(timer)
      if (clock) clearInterval(clock)
      window.removeEventListener("offline", disconnected)
      window.removeEventListener("online", update)
      window.removeEventListener("focus", update)
      document.removeEventListener("visibilitychange", update)
    }
  }, [refresh, setup, live, campaign])
  const send: Context["send"] = async (route, body, success) => {
    if (busy) return
    setBusy(true)
    notice("")
    try {
      const result = await request(route, body)
      if (success) success(result)
      else notice("Changes saved.")
    } catch (e) {
      notice(e instanceof Error ? e.message : "Unable to save. Retry shortly.")
    } finally {
      if (!route.endsWith("logout")) await refresh()
      setBusy(false)
    }
  }
  const logout = (
    <button
      className="plain"
      onClick={() =>
        send(admin ? "admin-logout" : "logout", {}, () =>
          location.assign(admin ? "/admin/login" : "/"),
        )
      }
    >
      <LogOut />
      Log out
    </button>
  )
  const group = path.split("/")[1]
  const activeAdmin =
    (
      {
        payments: "bookings",
        members: "bookings",
        draw: "campaigns",
        activity: "settings",
        sessions: "settings",
      } as Record<string, string>
    )[group] || group
  const closeDrawer = () => drawer.current?.close()
  const memberItems = [
    ...(setup.member
      ? [
          {
            href: "/booking",
            label: "Book",
            hint: "Pick available numbers",
            Icon: Grid3x3,
            active: path === "booking",
          },
          {
            href: "/my-bookings",
            label: "My bookings",
            hint: "Receipts and status",
            Icon: ReceiptText,
            active: path === "my-bookings",
          },
        ]
      : []),
    {
      href: "/results",
      label: "Results",
      hint: "Published draw winners",
      Icon: Trophy,
      active: path === "results",
    },
    ...(!setup.member
      ? [
          {
            href: "/admin/login",
            label: "Admin",
            hint: "Organizer sign in",
            Icon: ShieldCheck,
            active: false,
          },
        ]
      : []),
  ]
  const nav = admin ? (
    <>
      {links.map(([key, label, Icon]) => (
        <Link
          key={key}
          href={"/admin/" + key}
          aria-current={key === activeAdmin ? "page" : undefined}
        >
          <Icon />
          {label}
        </Link>
      ))}
      <hr />
      <Link href="/">Member portal</Link>
      {logout}
    </>
  ) : (
    <>
      {memberItems.map(({ href, label, active }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? "page" : undefined}
        >
          {label}
        </Link>
      ))}
      {setup.member && logout}
    </>
  )
  const drawerNav = admin ? (
    <div className="drawer-list" onClick={(e) => {
      if ((e.target as Element).closest("a")) closeDrawer()
    }}>
      {data?.campaign && (
        <div className="drawer-campaign">
          <small>Current campaign</small>
          <div className="row justify-between">
            <strong>{data.campaign.name}</strong>
            <span className="state">
              {data.campaign.state.charAt(0) +
                data.campaign.state.slice(1).toLowerCase()}
            </span>
          </div>
        </div>
      )}
      {links.map(([key, label, Icon]) => {
        const active =
          key === "settings"
            ? group === "settings" || group === "activity"
            : key === activeAdmin
        return (
          <Link
            key={key}
            href={"/admin/" + key}
            className="drawer-item"
            aria-current={active ? "page" : undefined}
          >
            <span className="drawer-icon">
              <Icon />
            </span>
            <span className="drawer-text">{label}</span>
            {!active && <ChevronRight className="drawer-arrow" aria-hidden="true" />}
          </Link>
        )
      })}
      <Link
        href="/admin/sessions"
        className="drawer-item"
        aria-current={group === "sessions" ? "page" : undefined}
      >
        <span className="drawer-icon">
          <MonitorSmartphone />
        </span>
        <span className="drawer-text">Active sessions</span>
        {group !== "sessions" && (
          <ChevronRight className="drawer-arrow" aria-hidden="true" />
        )}
      </Link>
    </div>
  ) : (
    <div className="drawer-list" onClick={(e) => {
      if ((e.target as Element).closest("a")) closeDrawer()
    }}>
      {memberItems.map(({ href, label, hint, Icon, active }) => (
        <Link
          key={href}
          href={href}
          className="drawer-item"
          aria-current={active ? "page" : undefined}
        >
          <span className="drawer-icon">
            <Icon />
          </span>
          <span className="drawer-text">
            <span>{label}</span>
            <small>{hint}</small>
          </span>
          {!active && <ChevronRight className="drawer-arrow" aria-hidden="true" />}
        </Link>
      ))}
    </div>
  )
  const drawerFooter = (admin || setup.member) ? (
    <div
      className="drawer-footer"
      onClick={(e) => {
        if ((e.target as Element).closest("a")) closeDrawer()
      }}
    >
      {admin && (
        <Link href="/" className="drawer-sublink">
          <span>Member portal</span>
          <ArrowUpRight aria-hidden="true" />
        </Link>
      )}
      <button
        className="secondary drawer-logout"
        onClick={() => {
          closeDrawer()
          void send(admin ? "admin-logout" : "logout", {}, () =>
            location.assign(admin ? "/admin/login" : "/"),
          )
        }}
      >
        <LogOut />
        Log out
      </button>
    </div>
  ) : null
  return (
    <div className={"frame" + (admin ? " has-dock" : "")}>
      <header>
        <div className="wrap row justify-between">
          <Brand admin={admin} />
          {admin ? (
            <span className="desktop">Organizer portal</span>
          ) : (
            <nav className="desktop row">{nav}</nav>
          )}
          <button
            className="mobile plain menu-trigger"
            aria-label="Open menu"
            onClick={() => drawer.current?.showModal()}
          >
            <Menu />
          </button>
        </div>
      </header>
      <dialog
        ref={drawer}
        className="nav-drawer"
        aria-label={admin ? "Organizer menu" : "Navigation menu"}
        onClick={(e) => {
          if (e.target === drawer.current) closeDrawer()
        }}
      >
        <div className="drawer-shell">
          <div className="drawer-head">
            <div>
              <Brand admin={admin} compact />
              <small className="drawer-role">
                {admin ? "Organizer portal" : "Member portal"}
              </small>
            </div>
            <button
              type="button"
              className="secondary drawer-close"
              onClick={closeDrawer}
              aria-label="Close menu"
            >
              <X />
            </button>
          </div>
          <nav className="drawer-body">{drawerNav}</nav>
          {drawerFooter}
        </div>
      </dialog>
      {message && (
        <div className="toast" role="status">
          {message}
          <button
            aria-label="Dismiss"
            className="plain"
            onClick={() => notice("")}
          >
            <X />
          </button>
        </div>
      )}
      <div className={"wrap grow " + (admin ? "workspace" : "member")}>
        {admin && (
          <aside>
            <nav className="side">{nav}</nav>
          </aside>
        )}
        <main className={!path || path === "admin/login" ? "entry" : ""}>
          {!setup.connected ? (
            <div className="panel center">
              <h1>Backend unavailable</h1>
              <p>Bookings are disabled until setup is complete.</p>
            </div>
          ) : (
            <>
              {(offline || sync) && (
                <div role="alert" className="warning row">
                  {offline
                    ? "Offline or disconnected. Reconnecting…"
                    : "Reconnecting to live updates. Checking periodically."}
                  <button className="plain" onClick={refresh}>
                    Retry
                  </button>
                </div>
              )}
              {!data ? (
                !offline && (
                  <p role="status" className="center">
                    Loading…
                  </p>
                )
              ) : (
                <App.Provider
                  value={{
                    data,
                    setup,
                    path,
                    busy: busy || offline,
                    now,
                    selectCampaign,
                    notice,
                    openDialog: (options) => {
                      notice("")
                      openDialog(options)
                    },
                    send,
                  }}
                >
                  {dialog && (
                    <ActionDialog
                      options={dialog}
                      close={() => openDialog(null)}
                      busy={busy || offline}
                      statuses={data.statuses}
                    />
                  )}
                  {admin ? (
                    <Admin createNew={createNew} />
                  ) : path === "booking" ? (
                    <Booking key={data.campaign?.id} />
                  ) : path === "my-bookings" ? (
                    <Receipts />
                  ) : path === "results" ? (
                    <Winners />
                  ) : path === "privacy" || path === "terms" ? (
                    <Policy />
                  ) : (
                    <Login />
                  )}
                </App.Provider>
              )}
            </>
          )}
        </main>
      </div>
      {!admin && (
        <footer className="site-footer">
          <div className="wrap footer-inner">
            <span className="footer-tagline">Pick. Book. Win.</span>
            <nav className="footer-links" aria-label="Footer">
              <Link href="/terms">Terms</Link>
              <span className="footer-dot" aria-hidden="true">
                ·
              </span>
              <Link href="/privacy">Privacy</Link>
              {data?.config.owner && (
                <>
                  <span className="footer-dot" aria-hidden="true">
                    ·
                  </span>
                  <a
                    href={chat(data.config.owner)}
                    target="_blank"
                    rel="noreferrer"
                    className="footer-wa"
                  >
                    <MessageCircle aria-hidden="true" />
                    WhatsApp support
                  </a>
                </>
              )}
            </nav>
          </div>
        </footer>
      )}
      {admin && (
        <nav className="admin-dock" aria-label="Quick navigation">
          {adminTabs.map(([key, label, Icon]) => (
            <Link
              key={key}
              href={"/admin/" + key}
              className="dock-item"
              aria-current={key === activeAdmin ? "page" : undefined}
            >
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}
          <button
            type="button"
            className="dock-item"
            aria-haspopup="dialog"
            aria-current={
              !adminTabs.some(([key]) => key === activeAdmin)
                ? "true"
                : undefined
            }
            onClick={() => drawer.current?.showModal()}
          >
            <MoreHorizontal aria-hidden="true" />
            <span>More</span>
          </button>
        </nav>
      )}
    </div>
  )
}
function Login() {
  const { data, send, busy, path } = useApp()
  const admin = path === "admin/login"
  return (
    <form
      className="panel stack login"
      onSubmit={(e) => {
        e.preventDefault()
        void send(
          admin ? "admin-login" : "join",
          Object.fromEntries(new FormData(e.currentTarget)),
          () => location.assign(admin ? "/admin/dashboard" : "/booking"),
        )
      }}
    >
      <div>
        <h1>{admin ? "Admin sign in" : "Member sign in"}</h1>
        <p>
          {admin
            ? "Enter your organizer passcode."
            : "Use your WhatsApp number to book tokens and receive updates from the organizer."}
        </p>
      </div>
      {admin ? (
        <Password />
      ) : (
        <>
          <label>
            Country
            <select name="country">
              {data.config.countries.map((k) => (
                <option value={k} key={k}>
                  {countryNames[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            WhatsApp number
            <input
              name="number"
              type="tel"
              required
              maxLength={24}
              autoComplete="tel-national"
              inputMode="tel"
              placeholder="Enter mobile number"
            />
          </label>
        </>
      )}
      <button disabled={busy}>
        {busy ? "Please wait…" : admin ? "Sign in" : "Continue"}
        <ArrowRight />
      </button>
      {admin && (
        <div className="text-center muted">
          <Link href="/">Return to member sign in</Link>
        </div>
      )}
    </form>
  )
}
function Policy() {
  const { path, setup } = useApp()
  return (
    <article className="panel stack policy">
      {path === "privacy" ? (
        <>
          <h1>Privacy notice</h1>
          <p>
            Your number is self-reported. The organizer uses it and your name to
            manage reservations and contact you. A session cookie identifies
            this browser for seven days. Signing out ends access. Re-entering a
            number does not recover bookings.
          </p>
          <p>
            Only token status, campaign details and results are public. We show
            your name in results only if you agree. Opening WhatsApp shares the
            prepared text with WhatsApp. You choose whether to send it.
          </p>
          <p>
            {setup.local
              ? "Records on this device are temporary and are cleared when the local server stops."
              : "The organizer keeps bookings and audit history until removed under their retention policy."}{" "}
            Contact the organizer via support to request access, correction or
            removal.
          </p>
        </>
      ) : (
        <>
          <h1>Terms of entry</h1>
          <p>
            {setup.mode === "FREE"
              ? "Entry is free. Check the organizer’s eligibility rules and dates before participating."
              : "The organizer reviews reservations manually. Booking a token or opening WhatsApp does not confirm payment."}
          </p>
          <p>
            Selection alone does not reserve a number. Reservations may expire
            or be cancelled. Only confirmed tokens participate, each with the
            same chance. The stored result is final.
          </p>
        </>
      )}
      <Link href="/">Back to {siteName}</Link>
    </article>
  )
}
