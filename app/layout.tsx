import "@fontsource-variable/inter"
import monogram from "@/images/luckyslot-monogram.svg"
import "./globals.css"
export const metadata = {
  title: "LuckySlot · Pick. Book. Win.",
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
