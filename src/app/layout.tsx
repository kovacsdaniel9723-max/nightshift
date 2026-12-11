import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, DM_Sans } from "next/font/google";
import "./globals.css";

const sans = DM_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-body",
  display: "swap",
});

const display = Barlow_Condensed({
  subsets: ["latin", "latin-ext"],
  weight: ["600", "700", "800", "900"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Nightshift Budapest — Küldetések",
  description: "Budapesti küldetések két telefon között.",
  applicationName: "Nightshift",
  appleWebApp: { capable: true, title: "Nightshift", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#101019",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hu" className={sans.variable + " " + display.variable}>
      <head>
        <link rel="manifest" href="/nightshift/manifest.json" />
        <link rel="apple-touch-icon" href="/nightshift/icon-192.png" />
      </head>
      <body>{children}</body>
    </html>
  );
}
