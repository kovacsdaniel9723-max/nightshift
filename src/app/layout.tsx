import type { Metadata, Viewport } from "next";
import { Fraunces, Outfit } from "next/font/google";
import "./globals.css";

const sans = Outfit({
  subsets: ["latin", "latin-ext"],
  variable: "--font-sans",
  display: "swap",
});

const display = Fraunces({
  subsets: ["latin", "latin-ext"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Nightshift Budapest",
  description: "Közös éjszakai kaland két telefonra, Budapesten.",
  applicationName: "Nightshift Budapest",
  appleWebApp: { capable: true, title: "Nightshift", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#100c16",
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
