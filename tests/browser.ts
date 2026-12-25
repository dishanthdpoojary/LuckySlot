import { chromium, type Page } from "playwright"
import sharp from "sharp"
import { mkdirSync } from "node:fs"
import assert from "node:assert/strict"
export async function run(origin: string, pass: string) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  })
  const admin = await browser.newPage(),
    guest = await browser.newPage({ hasTouch: true }),
    other = await browser.newPage()
  const errors: string[] = []
  mkdirSync("test-output", { recursive: true })
  for (const p of [admin, guest, other]) {
    p.setDefaultTimeout(15000)
    p.on("dialog", (d) => {
      errors.push("Unexpected browser popup: " + d.type())
      void d.dismiss()
    })
    p.on("pageerror", (e) => errors.push(e.message))
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 250))
    })
  }
  async function shot(p: Page, name: string) {
    await p.evaluate(() => document.fonts.ready)
    assert.equal(await p.title(), "A2 Farms · Pick. Book. Win.")
    assert.equal(await p.locator("header .brand").innerText(), "A2 Farms")
    const logo = await p.locator("header .brand img").getAttribute("src")
    assert.match(logo || "", /a2-monogram.*\.svg$/)
    assert.equal(await p.locator('link[rel="icon"]').getAttribute("href"), logo)
    assert.doesNotMatch(
      await p.locator("body").innerText(),
      /\bdemo(?:nstration)?\b|simulated payments|no otp required/i,
    )
    for (const width of [320, 360, 390, 768, 1024, 1440]) {
      await p.setViewportSize({ width, height: width < 700 ? 844 : 960 })
      const stats = await p.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        small: [
          ...document.querySelectorAll(
            "button,.button,.token,input:not([type=checkbox]),select",
          ),
        ]
          .filter(
            (e) =>
              e.getBoundingClientRect().width &&
              (e.getBoundingClientRect().width < 43.9 ||
                e.getBoundingClientRect().height < 43.9),
          )
          .map((e) => e.outerHTML.slice(0, 110)),
      }))
      if (stats.overflow || stats.small.length)
        errors.push(JSON.stringify({ name, width, ...stats }))
      if ([320, 390, 1440].includes(width))
        await p.screenshot({ path: `test-output/${name}-${width}.png` })
    }
    console.log(name, "checked")
  }
  const click = (p: Page, name: string) =>
    p.getByRole("button", { name, exact: true }).first().click()
  async function visit(p: Page, path: string) {
    await p.goto(origin + path)
    await p.locator("main h1, main form, main section").first().waitFor()
  }
  async function join(p: Page) {
    await visit(p, "/")
    await p.getByLabel("WhatsApp number").fill("9876543210")
    await click(p, "Continue")
    await p.waitForURL("**/booking")
    await p.locator('header a[href="/my-bookings"]').waitFor()
    assert.equal(await p.locator('nav a[href="/admin/login"]').count(), 0)
  }
  try {
    await visit(guest, "/")
    const privateContact = "+971501234567"
    const publicView = await guest.evaluate(async () =>
      (
        await fetch("/api/view", {
          method: "POST",
          headers: { "x-luckyslot": "1" },
          body: "{}",
        })
      ).text(),
    )
    assert.ok(!publicView.includes(privateContact))
    assert.equal(await guest.locator("form a").count(), 0)
    assert.equal(await guest.locator('footer a[href="/privacy"]').count(), 1)
    await guest.setViewportSize({ width: 390, height: 844 })
    await guest.getByRole("button", { name: "Open menu" }).click()
    await guest.getByRole("dialog", { name: "Navigation menu" }).waitFor()
    await guest.evaluate(() =>
      Promise.all(document.getAnimations().map((a) => a.finished)),
    )
    await guest.screenshot({ path: "test-output/drawer-member-390.png" })
    await guest.getByRole("button", { name: "Close menu" }).click()
    await guest.getByRole("dialog", { name: "Navigation menu" }).waitFor({ state: "hidden" })
    await shot(guest, "entry")
    for (const route of ["/terms", "/privacy"]) {
      await visit(guest, route)
      assert.doesNotMatch(
        await guest.locator("body").innerText(),
        /\bdemo(?:nstration)?\b|simulated payments/i,
      )
    }
    await visit(admin, "/admin/login")
    await admin.getByLabel("Passcode", { exact: true }).fill(pass)
    await click(admin, "Sign in")
    await admin.waitForURL("**/admin/dashboard")
    await visit(admin, "/admin/settings")
    assert.equal(await admin.getByLabel("Confirmation message").count(), 0)
    await admin.waitForLoadState("networkidle")
    await admin.getByLabel("Booking message").fill("Please reserve my tokens.")
    assert.ok(
      !(await admin.locator("body").innerText()).includes(privateContact),
    )
    await click(admin, "Show payment number")
    await admin.getByText(privateContact, { exact: true }).waitFor()
    await click(admin, "Hide number")
    await admin.locator("[name=owner]").fill(privateContact)
    await click(admin, "Save settings")
    await admin.getByText("Changes saved.").waitFor()
    await admin.locator("[name=owner]").fill("+919876543210")
    await click(admin, "Save settings")
    await admin.getByText("Changes saved.").waitFor()
    await admin.getByRole("link", { name: "Active sessions" }).click()
    await admin.waitForURL("**/admin/sessions")
    await admin.getByRole("heading", { name: "Active sessions" }).waitFor()
    await admin.getByText("1 of 2 devices").waitFor()
    await admin.getByText("This device").waitFor()
    await shot(admin, "sessions")
    await visit(admin, "/admin/campaigns?new=1")
    await admin.locator("[name=name]").fill("Weekend pottery workshop")
    await admin
      .locator("textarea[name=description]")
      .fill("A studio session for two, including clay and firing.")
    const buffer = await sharp(
      Buffer.from(
        `<svg width="400" height="400" xmlns="http://www.w3.org/2000/svg"><rect width="400" height="400" fill="#EFF6FD"/><circle cx="279" cy="177" r="58" fill="none" stroke="#094873" stroke-width="23"/><path d="M72 100h193v125q0 77 -96 77T72 225Z" fill="#094873"/><path d="M72 130h193v39H72Z" fill="#3DA9DD"/></svg>`,
      ),
    )
      .png()
      .toBuffer()
    await admin
      .locator("input[type=file]")
      .setInputFiles({ buffer, name: "workshop.png", mimeType: "image/png" })
    await admin.getByAltText("Item preview").waitFor()
    await shot(admin, "campaign")
    await click(admin, "Publish")
    await admin.getByText("Published.").waitFor()
    await join(guest)
    await guest.getByRole("button", { name: "Token 4, Available" }).click()
    await guest.getByRole("button", { name: "Token 7, Available" }).click()
    await guest.setViewportSize({ width: 320, height: 844 })
    await guest.getByLabel("Member name").fill("Alex Example")
    await guest.setViewportSize({ width: 320, height: 520 })
    await guest.getByLabel("Show my name").check()
    await guest.setViewportSize({ width: 320, height: 844 })
    await click(guest, "Book tokens")
    await guest.getByText("Reservation saved").waitFor()
    assert.match(
      decodeURIComponent(
        (await guest
          .getByRole("link", { name: "Open WhatsApp" })
          .getAttribute("href")) || "",
      ),
      /Please reserve my tokens\.[\s\S]*Count: 2/,
    )
    await join(other)
    await visit(other, "/my-bookings")
    await other.getByText("No bookings in this session.").waitFor()
    await visit(admin, "/admin/bookings")
    await admin.locator("tbody tr").first().waitFor()
    assert.equal(
      await admin.locator("tbody tr a").first().getAttribute("href"),
      "https://wa.me/919876543210",
    )
    await shot(admin, "admin")
    await admin.setViewportSize({ width: 390, height: 844 })
    await admin.getByRole("button", { name: "More", exact: true }).click()
    await admin.getByRole("dialog", { name: "Organizer menu" }).waitFor()
    await admin.evaluate(() =>
      Promise.all(document.getAnimations().map((a) => a.finished)),
    )
    await admin.screenshot({ path: "test-output/drawer-admin-390.png" })
    await admin.setViewportSize({ width: 320, height: 844 })
    await admin.screenshot({ path: "test-output/drawer-admin-320.png" })
    await admin.getByRole("button", { name: "Close menu" }).click()
    await admin.getByRole("dialog", { name: "Organizer menu" }).waitFor({ state: "hidden" })
    await admin.setViewportSize({ width: 1440, height: 960 })
    const modal = admin.getByRole("dialog")
    const choose = (name: string) =>
      modal.getByRole("button", { name, exact: true }).click()
    await click(admin, "Select page")
    await click(admin, "Approve 2")
    await modal.getByText("#4, #7").waitFor()
    await shot(admin, "approval")
    await admin.keyboard.press("Escape")
    await modal.waitFor({ state: "hidden" })
    assert.ok(
      await admin
        .getByRole("button", { name: "Approve 2" })
        .evaluate((e) => e === document.activeElement),
    )
    await click(admin, "Deselect")
    await click(admin, "Move")
    await modal.getByLabel("New token number").fill("7")
    await choose("Move token")
    await modal.getByText(/Choose an available number/).waitFor()
    await choose("Go back")
    await click(admin, "Approve")
    await choose("Approve")
    await admin.locator("tbody .Confirmed").waitFor()
    await guest.locator(".receiptRow .Confirmed").waitFor()
    await click(admin, "Reverse")
    const reason = modal.getByLabel("Reason for reversal")
    await reason.fill("  a ")
    await choose("Reverse")
    await modal.getByText("Enter at least 3 characters.").waitFor()
    await reason.fill("Incorrect booking")
    await shot(admin, "reversal")
    await choose("Reverse")
    await admin.locator("tbody tr").first().locator(".Pending").waitFor()
    await click(admin, "Approve")
    await choose("Approve")
    await admin.locator("tbody .Confirmed").waitFor()
    await guest.setViewportSize({ width: 1440, height: 960 })
    await visit(guest, "/booking")
    const tip = guest.getByRole("tooltip")
    const paid = guest.getByRole("button", { name: "Token 4, Paid" })
    const unpaid = guest.getByRole("button", { name: "Token 7, Unpaid" })
    for (const [token, expected] of [
      [paid, "Token #4 (Booked - Paid)"],
      [unpaid, "Token #7 (Booked - Unpaid)"],
    ] as const) {
      await token.hover()
      assert.equal(await tip.innerText(), expected)
      if (token === paid)
        await guest.screenshot({ path: "test-output/token-paid-1440.png" })
      assert.ok(await token.isDisabled())
      assert.match(
        await token.evaluate((e) => getComputedStyle(e).cursor),
        /not-allowed/,
      )
      await guest.keyboard.press("Escape")
      await tip.waitFor({ state: "hidden" })
    }
    await guest.mouse.move(0, 0)
    await paid.focus()
    await guest.keyboard.press("Enter")
    assert.equal(await tip.innerText(), "Token #4 (Booked - Paid)")
    await guest.setViewportSize({ width: 320, height: 844 })
    await unpaid.tap({ force: true })
    assert.equal(await tip.innerText(), "Token #7 (Booked - Unpaid)")
    const box = await tip.boundingBox()
    assert.ok(box && box.x >= 0 && box.x + box.width <= 320)
    await guest.screenshot({ path: "test-output/token-unpaid-320.png" })
    assert.equal(await guest.locator(".token.Selected").count(), 0)
    const available = guest.getByRole("button", { name: "Token 8, Available" })
    await available.tap()
    await guest.getByRole("button", { name: "Token 8, Selected" }).waitFor()
    await shot(guest, "booking")
    await click(admin, "Cancel")
    await choose("Cancel 1 token")
    await admin.getByText("Cancelled", { exact: true }).last().waitFor()
    await visit(admin, "/admin/draw")
    await click(admin, "Close bookings")
    await choose("Close bookings")
    await click(admin, "Start Random Draw")
    await choose("Draw and publish")
    await admin.locator(".winner").waitFor()
    await visit(guest, "/results")
    await guest.locator(".winner").waitFor()
    assert.equal(await guest.locator(".number").innerText(), "#4")
    await shot(guest, "winner")
    await visit(admin, "/admin/reports")
    const download = admin.waitForEvent("download")
    await click(admin, "Export CSV")
    assert.equal((await download).suggestedFilename(), "a2-farms.csv")
    await visit(admin, "/admin/settings")
    await admin.locator("input[name=passcode]").fill(pass)
    await admin.locator("input[name=next]").fill(pass + "-rotated")
    await click(admin, "Update passcode")
    await admin.getByText("Passcode updated. Other sessions revoked.").waitFor()
    await click(admin, "Log out")
    await admin.waitForURL("**/admin/login")
    await admin.goto(origin + "/admin/bookings")
    await admin.waitForURL("**/admin/login")
    await admin.getByRole("heading", { name: "Admin sign in" }).waitFor()
    await guest.goto(origin + "/my-bookings")
    await guest.getByText("Alex Example", { exact: false }).first().waitFor()
    await click(guest, "Log out")
    await guest.waitForURL(origin + "/")
    await guest.locator('header a[href="/admin/login"]').waitFor()
    assert.deepEqual(errors, [])
  } catch (e) {
    for (const p of [admin, guest, other])
      console.log(p.url(), (await p.locator("body").innerText()).slice(0, 550))
    throw e
  } finally {
    await browser.close()
  }
}
