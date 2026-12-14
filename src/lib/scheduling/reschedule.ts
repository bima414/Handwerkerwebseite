import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { logActivity, logError } from "@/lib/audit";
import { appointmentMovedText } from "@/lib/email/content";
import { addAppointmentEvent, moveAppointmentEvent } from "@/lib/integrations/google-calendar";

type Db = SupabaseClient<Database>;

export type MoveInput = {
  businessId: string;
  businessName: string;
  userId: string;
  id: string;
  start: Date;
  end: Date;
  /** Nur beim Ersetzen über "Termin eintragen": neue Angaben übernehmen. */
  title?: string;
  location?: string | null;
  notes?: string;
  leadId?: string | null;
};

export type MoveResult =
  | { ok: true; moved: boolean; previousStart: string; customerHasEmail: boolean; chatPosted: boolean }
  | { ok: false; error: string };

/**
 * Verschiebt einen offenen Termin auf eine neue Zeit. Es entsteht kein zweiter Termin: Der Datensatz bekommt
 * die neuen Zeiten, damit der alte Zeitpunkt frei wird und Anfrage, Kunde und Google-Eintrag verknüpft bleiben.
 *
 * Der Kunde erfährt davon
 *   - per E-Mail: Ein Datenbank-Trigger reiht die Mail ein, wenn eine Adresse gespeichert ist (Versand über
 *     die E-Mail-Warteschlange, ohne eingerichteten Versand bleibt sie liegen),
 *   - im Website-Chat, falls er über den Chat angefragt hat: als Nachricht des Teams im selben Gespräch.
 *
 * Fehler bei Google halten die Verschiebung nicht auf, sie landen im Fehlerprotokoll.
 */
export async function moveAppointment(db: Db, input: MoveInput): Promise<MoveResult> {
  const { data: old } = await db
    .from("appointments")
    .select("id, starts_at, status, lead_id, customer_id, external_event_id, lead:leads(email, conversation_id), customer:customers(email)")
    .eq("id", input.id)
    .eq("business_id", input.businessId)
    .maybeSingle();
  if (!old) return { ok: false, error: "Termin nicht gefunden." };
  if (old.status !== "requested" && old.status !== "confirmed") return { ok: false, error: "Nur angefragte oder bestätigte Termine lassen sich verschieben." };
  if (input.start.getTime() < Date.now()) return { ok: false, error: "Der neue Termin liegt in der Vergangenheit." };

  const patch: Database["public"]["Tables"]["appointments"]["Update"] = {
    starts_at: input.start.toISOString(),
    ends_at: input.end.toISOString(),
    status: "confirmed",
  };
  if (input.title !== undefined) patch.title = input.title;
  if (input.location !== undefined) patch.location = input.location;
  if (input.notes) patch.notes = input.notes;

  let leadId = old.lead_id;
  let lead = old.lead;
  if (!leadId && input.leadId) {
    const { data: l } = await db.from("leads").select("customer_id, email, conversation_id").eq("id", input.leadId).eq("business_id", input.businessId).maybeSingle();
    if (l) {
      leadId = input.leadId;
      lead = { email: l.email, conversation_id: l.conversation_id };
      patch.lead_id = input.leadId;
      if (!old.customer_id) patch.customer_id = l.customer_id;
    }
  }

  const { data: updated, error } = await db
    .from("appointments")
    .update(patch)
    .eq("id", input.id)
    .eq("business_id", input.businessId)
    .in("status", ["requested", "confirmed"])
    .select("id, starts_at, ends_at, external_event_id")
    .maybeSingle();
  if (error) {
    if (error.code === "23P01") return { ok: false, error: "Der neue Termin überschneidet sich mit einem anderen Termin (inkl. Pufferzeit)." };
    return { ok: false, error: "Termin konnte nicht verschoben werden." };
  }
  if (!updated) return { ok: false, error: "Termin nicht gefunden." };

  if (leadId) await db.from("leads").update({ status: "appointment_confirmed" }).eq("id", leadId).eq("business_id", input.businessId);

  const moved = new Date(old.starts_at).getTime() !== input.start.getTime();
  let chatPosted = false;
  if (moved && lead?.conversation_id) {
    chatPosted = await postChatNotice(db, input, lead.conversation_id, old.starts_at, updated.starts_at);
  }

  await syncGoogle(db, input.businessId, updated);
  await logActivity(db, {
    businessId: input.businessId,
    actorId: input.userId,
    action: "appointment.moved",
    entityType: "appointment",
    entityId: input.id,
    metadata: { from: old.starts_at, to: updated.starts_at },
  });

  return {
    ok: true,
    moved,
    previousStart: old.starts_at,
    customerHasEmail: Boolean(lead?.email || old.customer?.email),
    chatPosted,
  };
}

/** Schreibt den Hinweis in das Chat-Gespräch, aus dem die Anfrage kam (nur Website-Chat). */
async function postChatNotice(db: Db, input: MoveInput, conversationId: string, previous: string, next: string) {
  const { data: conv } = await db.from("conversations").select("id, channel").eq("id", conversationId).eq("business_id", input.businessId).maybeSingle();
  if (!conv || conv.channel !== "widget") return false;
  const { error } = await db.from("messages").insert({
    business_id: input.businessId,
    conversation_id: conv.id,
    role: "staff",
    content: appointmentMovedText({ businessName: input.businessName, previous, next }),
    author_id: input.userId,
    metadata: { kind: "appointment_moved" },
  });
  if (error) return false;
  await db.from("conversations").update({ last_message_at: new Date().toISOString() }).eq("id", conv.id).eq("business_id", input.businessId);
  return true;
}

async function syncGoogle(db: Db, businessId: string, a: { id: string; starts_at: string; ends_at: string; external_event_id: string | null }) {
  try {
    const eventId = a.external_event_id ? await moveAppointmentEvent(businessId, a.external_event_id, a) : await addAppointmentEvent(businessId, a);
    if (eventId && eventId !== a.external_event_id) {
      await db.from("appointments").update({ external_event_id: eventId, external_calendar: "google" }).eq("id", a.id).eq("business_id", businessId);
    }
  } catch (error) {
    await logError("google_calendar.sync", error, { status: "moved" }, businessId);
  }
}
