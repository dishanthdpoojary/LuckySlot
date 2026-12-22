import { NextRequest } from "next/server"
import { db, mode, session } from "@/lib/server/db"
import { download } from "@/lib/server/images"
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ key: string }> },
) {
  try {
    const { key } = await params
    const bytes = await db().begin(async (tx) => {
      const [c] =
        await tx`select state from lucky.campaigns where image_key=${key} and mode=${mode}`
      if (
        !c ||
        (c.state === "DRAFT" &&
          !(await session(tx, true, req.cookies.get("ls_admin")?.value || "")))
      )
        return
      return download(tx, key)
    })
    if (bytes)
      return new Response(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "image/webp",
          "Cache-Control": "private, no-store",
        },
      })
  } catch {
    return new Response(null, { status: 503 })
  }
  return new Response(null, { status: 404 })
}
