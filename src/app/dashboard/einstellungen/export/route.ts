import { NextResponse } from "next/server";
import { getBusinessContext } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

// DSGVO Art. 20: Export aller Betriebsdaten als JSON. Nur Inhaber; alle Abfragen laufen über RLS.
const TABLES = [
  "business_settings",
  "services",
  "knowledge_documents",
  "customers",
  "leads",
  "conversations",
  "messages",
  "appointments",
  "time_off",
  "feedback",
  "offers",
  "offer_items",
  "invoices",
  "invoice_items",
  "subscriptions",
] as const;

const OMIT: Record<string, string[]> = {
  conversations: ["access_token_hash", "ip_hash"],
  feedback: ["token_hash"],
};

export async function GET() {
  const ctx = await getBusinessContext();
  if (!ctx) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  if (ctx.role !== "owner") return NextResponse.json({ error: "Nur der Inhaber kann einen Datenexport erstellen." }, { status: 403 });
  const supabase = await createClient();
  const result: Record<string, unknown> = {
    exported_at: new Date().toISOString(),
    business: ctx.business,
  };
  for (const table of TABLES) {
    const { data, error } = await supabase.from(table).select("*").eq("business_id", ctx.business.id).limit(50_000);
    if (error) return NextResponse.json({ error: `Export fehlgeschlagen (${table}).` }, { status: 500 });
    const omit = OMIT[table] ?? [];
    result[table] = (data ?? []).map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => !omit.includes(k))));
  }
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "business.exported", entityType: "business", entityId: ctx.business.id });
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(result, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="handwerkai-export-${date}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
