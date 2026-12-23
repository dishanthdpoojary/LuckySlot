import sharp from "sharp"
import { createClient } from "@supabase/supabase-js"
import { randomUUID } from "node:crypto"
import { type Tx, local, url, requireThat, Problem } from "./db"
const storage = () =>
  createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from("lucky-items")
export async function optimize(file: File) {
  requireThat(
    file.size > 0 && file.size <= 5242880,
    "Images must be at most 5 MB.",
    400,
  )
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), {
      limitInputPixels: 50000000,
      failOn: "warning",
    })
    const info = await image.metadata()
    if (
      !["jpeg", "png", "webp"].includes(info.format) ||
      file.type !== "image/" + info.format ||
      (info.pages || 1) > 1
    )
      throw Error()
    return await image
      .rotate()
      .resize(1280, 1280, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer()
  } catch {
    throw new Problem("Upload a valid, still JPG, PNG or WebP image.", 400)
  }
}
export async function upload(tx: Tx, file: File) {
  const key = randomUUID() + ".webp",
    buffer = await optimize(file)
  if (local) await tx`insert into lucky.demo_images values(${key},${buffer})`
  else
    requireThat(
      !(await storage().upload(key, buffer, { contentType: "image/webp" }))
        .error,
      "Image storage unavailable.",
      503,
    )
  return key
}
export async function download(tx: Tx | undefined, key: string) {
  if (local) {
    if (!tx) return
    return (await tx`select data from lucky.demo_images where key=${key}`)[0]
      ?.data as Uint8Array | undefined
  }
  const { data } = await storage().download(key)
  if (data) return new Uint8Array(await data.arrayBuffer())
}
