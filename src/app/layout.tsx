import type { Metadata, Viewport } from "next";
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de" className={`${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
