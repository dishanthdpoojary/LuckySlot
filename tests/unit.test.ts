import { test } from "node:test"
import assert from "node:assert/strict"
import { phone } from "../lib/server/db"
import { campaignSchema } from "../lib/server/operations"
import { optimize } from "../lib/server/images"
import { chat, csv } from "../lib/model"
import sharp from "sharp"
import { date } from "../components/shared"

test("Booking and expiry times use a 12-hour local clock", () => {
  for (const [time, expected] of [
    ["00:00", "12:00 AM"],
    ["09:05", "9:05 AM"],
    ["12:00", "12:00 PM"],
    ["19:47", "7:47 PM"],
    ["20:17", "8:17 PM"],
  ]) {
    assert.equal(
      date("2026-12-22T" + time + ":00").replace(/\s/g, " "),
      "22 Dec 2026, " + expected,
    )
  }
})

test("Country validation and encoding", () => {
  assert.equal(phone("9876543210", "IN"), "+919876543210")
  assert.equal(phone("050 123 4567", "AE"), "+971501234567")
  for (const input of [
    "12345",
    "1234567890",
    "+971501234567",
    "9876543210 ext 3",
  ])
    assert.throws(() => phone(input, "IN"))
  assert.equal(chat("+9100", "A & +"), "https://wa.me/9100?text=A%20%26%20%2B")
  assert.equal(csv([['"A"', " =1", "+91"]]), `"""A""","' =1","'+91"`)
})
test("Campaign bounds", () => {
  for (const n of [0, 1, 2.2, 2000, 2001])
    assert.equal(
      campaignSchema.safeParse({
        token_count: n,
        name: "Sample",
        description: "",
        publish: false,
        draw_date: null,
      }).success,
      [1, 2000].includes(n),
    )
})
test("Decode and re-encode uploads", async () => {
  const file = (buf: Uint8Array) =>
    new File([new Uint8Array(buf)], "x.png", { type: "image/png" })
  await assert.rejects(optimize(file(Buffer.from("not png"))))
  await assert.rejects(optimize(file(Buffer.alloc(5242881))))
  const image = await sharp({
    create: { width: 10, height: 10, channels: 3, background: "#FFFFFF" },
  })
    .png()
    .toBuffer()
  assert.equal(
    (await sharp(await optimize(file(image))).metadata()).format,
    "webp",
  )
})
