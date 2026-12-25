import "@fontsource-variable/inter"
import monogram from "@/images/a2-monogram.svg"
import { siteName } from "@/lib/model"
import "./globals.css"
export const metadata = {
  title: siteName + " · Pick. Book. Win.",
  applicationName: siteName,
  description: "Choose your numbers and follow the draw.",
  icons: {
    icon: { url: monogram.src, type: "image/svg+xml", sizes: "any" },
  },
}
export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
