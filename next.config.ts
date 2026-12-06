import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  // Bewusst ohne cacheComponents: Mandantendaten werden nie serverseitig zwischengespeichert (siehe ARCHITECTURE.md, ADR 1).
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        // Grundschutz für jede Antwort (Seiten, API, statische Dateien, Widget).
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        // App-Seiten dürfen nicht in fremde Seiten eingebettet werden (Clickjacking-Schutz).
        source: "/((?!api/widget|widget.js|feedback).*)",
        headers: [{ key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: "frame-ancestors 'none'" }],
      },
    ];
  },
};

export default nextConfig;
