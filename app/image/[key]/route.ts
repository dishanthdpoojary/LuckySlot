import { NextRequest } from "next/server"
import { db, local, mode, session } from "@/lib/server/db"
import { download } from "@/lib/server/images"
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ key: string }> },
) {
  try {
    const { key } = await params
    const row = await db().begin(async (tx) => {
      const [c] =
        await tx`select state from lucky.campaigns where image_key=${key} and mode=${mode}`
      if (
        !c ||
        (c.state === "DRAFT" &&
          !(await session(tx, true, req.cookies.get("ls_admin")?.value || "")))
      )
        return
      return {
        isDraft: c.state === "DRAFT",
        bytes: local ? await download(tx, key) : undefined,
      }
    })
    if (!row) return new Response(null, { status: 404 })
    const bytes = row.bytes ?? (await download(undefined, key))
    if (bytes)
      return new Response(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "image/webp",
          "Cache-Control": row.isDraft
            ? "private, no-store"
            : "public, max-age=31536000, immutable",
        },
      })
  } catch {
    return new Response(null, { status: 503 })
  }
  return new Response(null, { status: 404 })
}
