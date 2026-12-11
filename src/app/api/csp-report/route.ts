import { NextResponse, type NextRequest } from "next/server";
import { clientIp, hashIp, rateLimit } from "@/lib/security";
import { logError } from "@/lib/audit";
import { MAX_REPORT_BYTES, parseReports } from "@/lib/csp-report";

/**
 * Empfängt CSP-Verstoßberichte (report-uri: application/csp-report, Reporting API: application/reports+json)
 * und legt sie ohne personenbezogene Daten im Fehlerprotokoll ab (source = "csp").
 * Antwortet immer 204, damit Browser nicht erneut senden; Missbrauch begrenzt das Rate Limit.
 */

export async function POST(req: NextRequest) {
  const done = new NextResponse(null, { status: 204 });
  // Größe vor dem Lesen prüfen (Content-Length), danach nochmals am gelesenen Text.
  if (Number(req.headers.get("content-length") ?? 0) > MAX_REPORT_BYTES) return new NextResponse(null, { status: 413 });
  if (!(await rateLimit(`csp:${hashIp(clientIp(req.headers))}`, 60, 60))) return done;
  try {
    const text = await req.text();
    if (text.length > MAX_REPORT_BYTES) return new NextResponse(null, { status: 413 });
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return new NextResponse(null, { status: 400 });
    }
    for (const v of parseReports(body)) {
      await logError("csp", `${v.directive} blockiert ${v.blocked || "?"} auf ${v.document || "?"}`, v);
    }
  } catch {
    // Ein fehlerhafter Bericht darf keinen 500er auslösen.
  }
  return done;
}
