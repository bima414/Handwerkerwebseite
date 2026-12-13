import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "@/lib/zod";

/**
 * WhatsApp Business Platform (Cloud API von Meta) ohne SDK: Signaturprüfung, Auslesen der Webhooks, Senden.
 * Antworten auf eine Kundennachricht innerhalb von 24 Stunden sind Service-Nachrichten und bei Meta kostenlos.
 * Von sich aus schreibt die Plattform niemandem (das wären kostenpflichtige Vorlagen-Nachrichten).
 */

/** Prüft X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(App-Secret, roher Body). */
export function verifyMetaSignature(appSecret: string, rawBody: string, header: string | null): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex"));
  const given = Buffer.from(header.slice("sha256=".length));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const messageSchema = z.object({
  from: z.string().regex(/^\d{6,20}$/),
  id: z.string().min(1).max(200),
  type: z.string().max(40),
  text: z.object({ body: z.string() }).optional(),
});

const valueSchema = z.object({
  metadata: z.object({ phone_number_id: z.string().regex(/^\d{3,64}$/) }),
  contacts: z.array(z.object({ wa_id: z.string().optional(), profile: z.object({ name: z.string().optional() }).optional() })).optional(),
  messages: z.array(z.unknown()).optional(),
});

const payloadSchema = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(z.object({ changes: z.array(z.object({ field: z.string(), value: z.unknown() })) })),
});

export type InboundWhatsapp = {
  phoneNumberId: string;
  /** WhatsApp-ID des Absenders = Telefonnummer ohne "+". */
  from: string;
  messageId: string;
  /** Text der Nachricht, bei Bildern, Sprachnachrichten usw. null. */
  text: string | null;
  type: string;
  profileName: string | null;
};

/** Liest alle eingehenden Kundennachrichten aus einem Webhook. Statusmeldungen (zugestellt, gelesen) werden ignoriert. */
export function parseWhatsappWebhook(body: unknown): InboundWhatsapp[] {
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) return [];
  const out: InboundWhatsapp[] = [];
  for (const entry of parsed.data.entry) {
    for (const change of entry.changes) {
      if (change.field !== "messages") continue;
      const value = valueSchema.safeParse(change.value);
      if (!value.success) continue;
      for (const raw of value.data.messages ?? []) {
        const m = messageSchema.safeParse(raw);
        if (!m.success) continue;
        const contact = value.data.contacts?.find((c) => c.wa_id === m.data.from) ?? value.data.contacts?.[0];
        out.push({
          phoneNumberId: value.data.metadata.phone_number_id,
          from: m.data.from,
          messageId: m.data.id,
          type: m.data.type,
          text: m.data.type === "text" && m.data.text ? m.data.text.body.trim().slice(0, 2000) || null : null,
          profileName: contact?.profile?.name?.trim().slice(0, 100) || null,
        });
      }
    }
  }
  return out;
}

/** WhatsApp stellt Text ohne Markdown dar, *fett* und _kursiv_ würden aber umgedeutet: neutralisieren. */
export function whatsappText(text: string): string {
  return text.replace(/[*_~`]/g, "").slice(0, 4000);
}

export async function sendWhatsappText(
  cfg: { accessToken: string; graphVersion: string },
  phoneNumberId: string,
  to: string,
  text: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; status: number }> {
  const res = await fetchImpl(`https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { body: whatsappText(text), preview_url: false } }),
    signal: AbortSignal.timeout(10_000),
  });
  return { ok: res.ok, status: res.status };
}
