import { z } from "@/lib/zod";

/** Strukturierte Ausgabe des KI-Assistenten. Wird vom Modell befüllt und serverseitig validiert. */
export const assistantOutputSchema = z.object({
  reply: z.string().describe("Antwort an den Kunden auf Deutsch, höflich, Sie-Form, max. 5 Sätze."),
  intent: z
    .enum(["question", "appointment", "callback", "quote_request", "complaint", "emergency", "other"])
    .describe("Hauptanliegen des Kunden"),
  needs_human: z.boolean().describe("true, wenn ein Mitarbeiter übernehmen sollte"),
  customer_name: z.string().describe("Name des Kunden, falls genannt, sonst leer"),
  customer_phone: z.string().describe("Telefonnummer, falls genannt, sonst leer"),
  customer_email: z.string().describe("E-Mail-Adresse, falls genannt, sonst leer"),
  concern_summary: z.string().describe("Kurze sachliche Zusammenfassung des Anliegens, max. 2 Sätze, sonst leer"),
  wants_appointment: z.boolean().describe("true, wenn der Kunde einen Termin vor Ort wünscht"),
});

export type AssistantOutput = z.infer<typeof assistantOutputSchema>;

export type ChatTurn = { role: "customer" | "assistant" | "staff"; content: string };

export type BusinessKnowledge = {
  businessName: string;
  /** Branche aus businesses.industry, steuert branchenabhängige Regeln. */
  industry: string;
  assistantName: string;
  phone: string | null;
  serviceArea: string;
  openingHours: string;
  services: { name: string; description: string; price_info: string | null; duration_minutes: number | null }[];
  excludedServices: string;
  escalationRules: string;
  emergencyInfo: string;
  documents: { kind: string; title: string; content: string }[];
  appointmentsEnabled: boolean;
};
