import { NextResponse, type NextRequest } from "next/server";
import { serverEnv } from "@/lib/env";
import { logError } from "@/lib/audit";
import { rateLimit } from "@/lib/security";
import { channelPseudonym, phoneConfig } from "@/lib/channels/config";
import { twimlAsk, twimlHangup, twimlHold, verifyTwilioSignature } from "@/lib/channels/twilio";
import { handleTurn, openConversation, resolveChannelBusiness, respondToPending, saveCustomerMessage } from "@/lib/channels/service";
import { getProvider } from "@/lib/ai/provider";
import { PHONE_BUSY, PHONE_GOODBYE, PHONE_HOLD, PHONE_HUMAN_REPLY, PHONE_SILENCE_REPLY, PHONE_UNAVAILABLE } from "@/lib/channels/script";

/**
 * KI-Telefonassistent über Twilio. Der Betrieb leitet Anrufe, die er nicht annimmt, per Rufumleitung auf eine
 * Twilio-Nummer um. Twilio ruft diese Route bei Anrufbeginn und nach jedem gesprochenen Satz auf
 * (?schritt=antwort). Mit KI sagt der Assistent sofort "Einen Moment bitte" und Twilio holt die Antwort in einem
 * zweiten Aufruf (?schritt=denken), damit der Anrufer nicht in Stille wartet. Jede Anfrage ist mit dem Twilio Auth Token signiert und wird geprüft.
 * Ausgeschaltet (Standard, PHONE_PROVIDER nicht "twilio"): 404.
 */

export const maxDuration = 30;

const E164 = /^\+[1-9]\d{5,14}$/;
const CALL_SID = /^CA[0-9a-f]{32}$/;
/** Nummern, die Twilio für unterdrückte Rufnummern meldet. */
const ANONYMOUS = new Set(["+266696687", "+86282452253", "+8656696", "+2562533", "+7378742833"]);

function xml(body: string, status = 200) {
  return new NextResponse(body, { status, headers: { "Content-Type": "text/xml; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function GET() {
  return new NextResponse(null, { status: 405 });
}

export async function POST(req: NextRequest) {
  const cfg = phoneConfig();
  if (!cfg) return new NextResponse(null, { status: 404 });

  const raw = await req.text();
  if (raw.length > 20_000) return new NextResponse(null, { status: 413 });
  const params = Object.fromEntries(new URLSearchParams(raw));
  // Twilio signiert die bei der Nummer hinterlegte URL. NEXT_PUBLIC_APP_URL muss deshalb genau diese Basis-URL sein.
  const url = `${serverEnv.appUrl}${req.nextUrl.pathname}${req.nextUrl.search}`;
  if (!verifyTwilioSignature(cfg.authToken, url, params, req.headers.get("x-twilio-signature"))) {
    return new NextResponse(null, { status: 403 });
  }

  const to = params.To ?? "";
  const callSid = params.CallSid ?? "";
  if (!E164.test(to) || !CALL_SID.test(callSid)) return new NextResponse(null, { status: 400 });
  const from = params.From ?? "";
  const callerPhone = E164.test(from) && !ANONYMOUS.has(from) ? from : null;
  const voice = { voice: cfg.voice };

  const action = new URL(url);
  action.searchParams.set("schritt", "antwort");
  action.searchParams.delete("still");
  const step = req.nextUrl.searchParams.get("schritt");

  try {
    const cb = await resolveChannelBusiness("twilio", to, "phone");
    if (!cb) return xml(twimlHangup(PHONE_UNAVAILABLE, voice));

    // Kostenschutz: Gesprächsrunden pro Betrieb und Tag sowie pro Anrufer und Stunde.
    // Der Schritt "denken" setzt eine schon gezählte Runde fort und zählt nicht erneut.
    if (step !== "denken") {
      const okBusiness = await rateLimit(`phone:daily:${cb.business.id}`, 500, 86_400);
      const okCaller = await rateLimit(`phone:caller:${channelPseudonym(callerPhone ?? callSid)}`, 40, 3_600);
      if (!okBusiness || !okCaller) return xml(twimlHangup(PHONE_BUSY, voice));
    }

    const conv = await openConversation(cb, ["twilio", to, callSid]);
    if (conv.status === "closed") return xml(twimlHangup(PHONE_GOODBYE, voice));
    if (step === "denken") {
      const turn = await respondToPending(cb, conv, { callerPhone, timeoutMs: 9_000 });
      if (!turn) return xml(twimlAsk(PHONE_SILENCE_REPLY, action.toString(), voice));
      if (!turn.reply) return xml(twimlHangup(PHONE_HUMAN_REPLY, voice));
      return xml(turn.end ? twimlHangup(turn.reply, voice) : twimlAsk(turn.reply, action.toString(), voice));
    }
    if (step !== "antwort") return xml(twimlAsk(conv.greeting, action.toString(), voice));

    const speech = (params.SpeechResult ?? "").trim().slice(0, 2000);
    if (!speech) {
      if (req.nextUrl.searchParams.get("still") === "1") return xml(twimlHangup(PHONE_GOODBYE, voice));
      const again = new URL(action);
      again.searchParams.set("still", "1");
      return xml(twimlAsk(PHONE_SILENCE_REPLY, again.toString(), voice));
    }

    if (getProvider()) {
      // Mit KI: Nachricht speichern, Zwischenansage, Antwort im nächsten Aufruf.
      const saved = await saveCustomerMessage(cb, conv, speech);
      if (saved.status === "human_takeover") return xml(twimlHangup(PHONE_HUMAN_REPLY, voice));
      const think = new URL(action);
      think.searchParams.set("schritt", "denken");
      return xml(twimlHold(PHONE_HOLD, think.toString(), voice));
    }
    const turn = await handleTurn(cb, conv, { text: speech, callerPhone, timeoutMs: 9_000 });
    if (!turn.reply) return xml(twimlHangup(PHONE_HUMAN_REPLY, voice));
    return xml(turn.end ? twimlHangup(turn.reply, voice) : twimlAsk(turn.reply, action.toString(), voice));
  } catch (error) {
    await logError("phone.twilio", error);
    return xml(twimlHangup("Es ist ein technischer Fehler aufgetreten. Bitte versuchen Sie es später noch einmal.", voice));
  }
}
