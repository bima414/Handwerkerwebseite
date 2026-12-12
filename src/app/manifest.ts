import type { MetadataRoute } from "next";

/** Ermöglicht „Zum Home-Bildschirm“: Auf iPhone und iPad ist das die Voraussetzung für Push-Benachrichtigungen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HandwerkAI",
    short_name: "HandwerkAI",
    description: "Anfragen, Termine und Kunden Ihres Handwerksbetriebs.",
    id: "/dashboard",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0b1b3d",
    lang: "de",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
