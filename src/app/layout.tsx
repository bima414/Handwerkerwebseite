import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Inter } from "next/font/google";
import "./globals.css";

// next/font lädt die Schrift beim Build und liefert sie selbst aus – keine Verbindung zu Google im Browser.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: {
    default: "HandwerkAI – Dein digitaler Mitarbeiter für den Handwerksbetrieb",
    template: "%s · HandwerkAI",
  },
  description:
    "HandwerkAI beantwortet Kundenanfragen rund um die Uhr, nimmt Terminwünsche auf und entlastet Ihr Büro. Entwickelt für Elektrobetriebe in Deutschland.",
};

export const viewport: Viewport = {
  themeColor: "#0b1b3d",
  width: "device-width",
  initialScale: 1,
};

// Jede Seite wird pro Anfrage gerendert: nur so bekommt jede Antwort eine eigene CSP-Nonce (siehe src/lib/csp.ts).
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return (
    <html lang="de" className={`${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
