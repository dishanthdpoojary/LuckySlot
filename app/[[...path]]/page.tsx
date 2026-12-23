import { cookies, headers } from "next/headers"
import { notFound, redirect } from "next/navigation"
import { connected, db, digest, key, local, mode, url } from "@/lib/server/db"
import { read } from "@/lib/server/read"
import { readSessionMeta } from "@/lib/server/sessions"
import type { View } from "@/lib/model"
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
  "admin/sessions",
  "admin/reports",
  "admin/draw",
  "admin/results",
]
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ path?: string[] }>
  searchParams: Promise<{ new?: string }>
}) {
  const path = ((await params).path || []).join("/")
  const createNew = (await searchParams).new === "1"
  if (path === "admin") redirect("/admin/dashboard")
  if (!routes.includes(path)) notFound()
  const jar = await cookies()
  const adminToken = jar.get("ls_admin")?.value || ""
  const guestToken = jar.get("ls_guest")?.value || ""
  const isAdminRoute = path.startsWith("admin/") && path !== "admin/login"
  const isMemberRoute = ["booking", "my-bookings"].includes(path)
  let available = connected,
    admin = false,
    member = false,
    initialData: View | undefined
  if (available) {
    try {
      ;[admin, member, initialData] = await db().begin(async (tx) => {
        let isAdmin = false,
          memberId: string | undefined
        if (adminToken || guestToken) {
          const [sess] = await tx`
            select
              ${
                adminToken
                  ? tx`(select admin_id from lucky.admin_sessions where hash=${digest(adminToken)} and revoked_at is null and expires_at>now() limit 1)`
                  : tx`null`
              } as admin_id,
              ${
                guestToken
                  ? tx`(select id from lucky.member_sessions where hash=${digest(guestToken)} and revoked_at is null and expires_at>now() limit 1)`
                  : tx`null`
              } as member_id`
          isAdmin = Boolean(sess?.admin_id)
          memberId = sess?.member_id || undefined
        }
        const isMember = Boolean(memberId)
        const willRedirect =
          (isAdminRoute && !isAdmin) ||
          (isMemberRoute && !isMember) ||
          (path === "admin/login" && isAdmin) ||
          (!path && isMember)
        if (isAdminRoute && isAdmin && adminToken) {
          const meta = readSessionMeta(await headers())
          await tx`
            update lucky.admin_sessions
            set
              ip = case when ip='' then ${meta.ip} else ip end,
              location = case when location='' then ${meta.location} else location end,
              os = case when os='' then ${meta.os} else os end,
              device_type = case when device_type='' then ${meta.device_type} else device_type end,
              browser = case when browser='' then ${meta.browser} else browser end
            where hash=${digest(adminToken)} and (ip='' or os='')`
        }
        const data = willRedirect
          ? undefined
          : ((await read(
              tx,
              isAdminRoute && isAdmin,
              path === "my-bookings" ? memberId : undefined,
              undefined,
              isAdminRoute && isAdmin ? digest(adminToken) : undefined,
            )) as unknown as View)
        return [isAdmin, isMember, data]
      })
    } catch {
      available = false
    }
  }
  if (isAdminRoute && !admin) redirect("/admin/login")
  if (isMemberRoute && !member) redirect("/")
  if (path === "admin/login" && admin) redirect("/admin/dashboard")
  if (!path && member) redirect("/booking")
  return (
    <Portal
      path={path}
      initialData={initialData}
      createNew={createNew}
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
