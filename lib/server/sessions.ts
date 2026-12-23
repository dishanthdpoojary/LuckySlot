export type SessionMeta = {
  ip: string
  location: string
  os: string
  device_type: string
  browser: string
}

function safeDecode(value: string | null) {
  if (!value) return ""
  try {
    return decodeURIComponent(value).trim().slice(0, 80)
  } catch {
    return value.trim().slice(0, 80)
  }
}

export function parseUserAgent(
  ua: string,
): Pick<SessionMeta, "os" | "device_type" | "browser"> {
  const s = ua.slice(0, 500)
  let os = "Unknown OS"
  if (/android/i.test(s)) os = "Android"
  else if (/ipad/i.test(s)) os = "iPadOS"
  else if (/iphone|ipod/i.test(s)) os = "iOS"
  else if (/cros/i.test(s)) os = "ChromeOS"
  else if (/windows/i.test(s)) os = "Windows"
  else if (/macintosh|mac os x/i.test(s)) os = "macOS"
  else if (/linux/i.test(s)) os = "Linux"

  let device_type = "Laptop / PC"
  if (
    /ipad|tablet|playbook|silk/i.test(s) ||
    (/android/i.test(s) && !/mobile/i.test(s))
  )
    device_type = "Tablet"
  else if (/mobile|iphone|ipod|android.*mobile|iemobile|opera mini/i.test(s))
    device_type = "Mobile phone"

  let browser = "Browser"
  if (/edg\//i.test(s)) browser = "Edge"
  else if (/opr\/|opera/i.test(s)) browser = "Opera"
  else if (/chrome|crios/i.test(s)) browser = "Chrome"
  else if (/firefox|fxios/i.test(s)) browser = "Firefox"
  else if (/safari/i.test(s)) browser = "Safari"

  return { os, device_type, browser }
}

export function readSessionMeta(headers: Headers): SessionMeta {
  const ipRaw =
    (process.env.VERCEL
      ? headers.get("x-vercel-forwarded-for")
      : headers.get("x-forwarded-for") || headers.get("x-real-ip")) || ""
  const ip =
    ipRaw.split(",")[0].trim().slice(0, 64) ||
    (process.env.VERCEL ? "Unknown" : "Localhost")
  const city = safeDecode(headers.get("x-vercel-ip-city"))
  const region = safeDecode(headers.get("x-vercel-ip-country-region"))
  const country = safeDecode(headers.get("x-vercel-ip-country"))
  const location =
    [city, region, country].filter(Boolean).join(", ") ||
    (ip === "Localhost" ||
    /^(127\.|::1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
      ? "Local network"
      : "Unknown location")
  const { os, device_type, browser } = parseUserAgent(
    headers.get("user-agent") || "",
  )
  return { ip, location, os, device_type, browser }
}
