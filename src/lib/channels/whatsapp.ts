import "server-only";
import { logError } from "@/lib/audit";
import { rateLimit, sha256 } from "@/lib/security";
import { channelPseudonym, type WhatsappConfig } from "./config";
import { sendWhatsappText, type InboundWhatsapp } from "./meta";
import { claimEvent, handleTurn, openConversation, resolveChannelBusiness } from "./service";
import { WHATSAPP_NON_TEXT_REPLY } from "./script";

/**
 * Verarbeitet eingehende WhatsApp-Nachrichten (nach der Signaturprüfung in der Route).
 * Antworten gehen nur an Absender, die gerade selbst geschrieben haben (kostenloses 24-Stunden-Fenster).
 */
export async function processWhatsappMessages(cfg: WhatsappConfig, messages: InboundWhatsapp[], fetchImpl: typeof fetch = fetch) {
  for (const msg of messages) {
    try {
      if (!(await claimEvent("meta", sha256(msg.messageId)))) continue;
      const cb = await resolveChannelBusiness("meta", msg.phoneNumberId, "whatsapp");
      if (!cb) continue;

      const okBusiness = await rateLimit(`whatsapp:daily:${cb.business.id}`, 3_000, 86_400);
      const okSender = await rateLimit(`whatsapp:sender:${channelPseudonym(`${msg.phoneNumberId}:${msg.from}`)}`, 30, 3_600);
      if (!okBusiness || !okSender) continue;

      const send = (text: string) => sendWhatsappText(cfg, msg.phoneNumberId, msg.from, text, fetchImpl);
      const conv = await openConversation(cb, ["meta", msg.phoneNumberId, msg.from]);
      if (conv.created) await send(conv.greeting);

      if (!msg.text) {
        await send(WHATSAPP_NON_TEXT_REPLY);
        continue;
      }
      const turn = await handleTurn(cb, conv, { text: msg.text, callerPhone: `+${msg.from}`, profileName: msg.profileName, timeoutMs: 30_000 });
      if (turn.reply) {
        const res = await send(turn.reply);
        if (!res.ok) await logError("whatsapp.send", new Error(`Meta antwortete mit ${res.status}`), { conversationId: conv.id }, cb.business.id);
      }
    } catch (error) {
      await logError("whatsapp.meta", error);
    }
  }
}
