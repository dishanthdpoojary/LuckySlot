import { cookies } from "next/headers"
import { notFound, redirect } from "next/navigation"
import { connected, db, key, local, mode, session, url } from "@/lib/server/db"
import Portal from "@/components/Portal"
const routes = [
  "",
  "booking",
  "my-bookings",
  "privacy",
  "terms",
  "results",
  "admin/login",
  "admin/dashboard",
  "admin/campaigns",
  "admin/bookings",
  "admin/members",
  "admin/payments",
  "admin/settings",
  "admin/activity",
  "admin/reports",
  "admin/draw",
  "admin/results",
]
export default async function Page({
  params,
}: {
  params: Promise<{ path?: string[] }>
}) {
  const path = ((await params).path || []).join("/")
  if (path === "admin") redirect("/admin/dashboard")
  if (!routes.includes(path)) notFound()
  const jar = await cookies()
  let available = connected,
    admin = false,
    member = false
  if (available && (jar.has("ls_admin") || jar.has("ls_guest")))
    try {
      ;[admin, member] = await db().begin(async (tx) => [
        !!(await session(tx, true, jar.get("ls_admin")?.value || "")),
        !!(await session(tx, false, jar.get("ls_guest")?.value || "")),
      ])
    } catch {
      available = false
    }
  if (path.startsWith("admin/") && path !== "admin/login" && !admin)
    redirect("/admin/login")
  if (["booking", "my-bookings"].includes(path) && !member) redirect("/")
  if (path === "admin/login" && admin) redirect("/admin/dashboard")
  if (!path && member) redirect("/booking")
  return (
    <Portal
      path={path}
      setup={{
        admin,
        member,
        connected: available,
        local,
        mode,
        url: available ? url : "",
        key: available ? key : "",
      }}
    />
  )
}
