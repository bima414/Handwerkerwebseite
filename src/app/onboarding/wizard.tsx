"use client";

import { useActionState, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Plus, Trash2 } from "lucide-react";
import { completeOnboarding } from "./actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { OpeningHoursEditor } from "@/components/business/opening-hours-editor";
import type { OpeningHours } from "@/lib/scheduling/opening-hours";
import type { FormState } from "@/lib/validation/common";
import { cn } from "@/lib/utils";

type Service = { name: string; price_info: string; duration_minutes: string; description: string };
type Faq = { question: string; answer: string };

// Vorschläge zum Antippen – der Betrieb entscheidet selbst, was übernommen wird. Keine Preise vorbelegt.
const SERVICE_SUGGESTIONS = [
  "Wallbox-Installation",
  "Elektroinstallation Neubau",
  "Altbausanierung Elektrik",
  "Zählerschrank-Modernisierung",
  "E-Check / Prüfung nach DGUV V3",
  "Photovoltaik-Anschluss",
  "Smart-Home-Installation",
  "Beleuchtung & Lichtplanung",
  "Störungsdienst / Fehlersuche",
  "Sat- und Netzwerktechnik",
];

const FAQ_SUGGESTIONS = [
  "Was kostet ein Termin vor Ort?",
  "Wie schnell können Sie kommen?",
  "Bieten Sie einen Notdienst an?",
  "Brauche ich für eine Wallbox eine Genehmigung?",
];

const STEPS = ["Leistungen", "Gebiet & Kontakt", "Öffnungszeiten", "Grenzen & Übergabe", "Häufige Fragen", "Assistent"];

export function OnboardingWizard({
  businessName,
  defaults,
  action: submitAction = completeOnboarding,
  hiddenFields = {},
  heading = "Ihren KI-Mitarbeiter einrichten",
}: {
  businessName: string;
  defaults: { display_phone: string; opening_hours: OpeningHours; city: string };
  /** Für die Einrichtung durch den Plattformbetreiber: eigene Server Action und versteckte Felder (z. B. business_id). */
  action?: (prev: FormState, formData: FormData) => Promise<FormState>;
  hiddenFields?: Record<string, string>;
  heading?: string;
}) {
  const [step, setStep] = useState(0);
  const [services, setServices] = useState<Service[]>([]);
  const [serviceArea, setServiceArea] = useState(defaults.city ? `${defaults.city} und Umgebung (ca. 30 km)` : "");
  const [displayPhone, setDisplayPhone] = useState(defaults.display_phone);
  const [hours, setHours] = useState<OpeningHours>(defaults.opening_hours);
  const [excluded, setExcluded] = useState("");
  const [escalation, setEscalation] = useState(
    "Beschwerden, Reklamationen, Fragen zu laufenden Aufträgen und Rechnungen sowie alle Anliegen, die eine Besichtigung vor Ort erfordern.",
  );
  const [emergency, setEmergency] = useState("");
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [assistantName, setAssistantName] = useState("Digitaler Assistent");
  const [greeting, setGreeting] = useState(`Hallo! Ich bin der digitale Assistent von ${businessName}. Wie kann ich Ihnen helfen?`);
  const [localError, setLocalError] = useState<string | null>(null);
  const [state, action] = useActionState<FormState, FormData>(submitAction, {});

  const payload = useMemo(
    () =>
      JSON.stringify({
        assistant_name: assistantName,
        greeting,
        services: services.map((s) => ({
          name: s.name,
          description: s.description,
          price_info: s.price_info,
          duration_minutes: s.duration_minutes ? Number(s.duration_minutes) : null,
        })),
        service_area: serviceArea,
        opening_hours: hours,
        display_phone: displayPhone,
        excluded_services: excluded,
        faqs: faqs.filter((f) => f.question.trim() && f.answer.trim()),
        escalation_rules: escalation,
        emergency_info: emergency,
      }),
    [assistantName, greeting, services, serviceArea, hours, displayPhone, excluded, faqs, escalation, emergency],
  );

  function validateStep(): string | null {
    if (step === 0 && services.filter((s) => s.name.trim().length >= 2).length === 0) return "Bitte mindestens eine Leistung angeben.";
    if (step === 1 && serviceArea.trim().length < 2) return "Bitte Ihr Einsatzgebiet angeben.";
    return null;
  }

  function next() {
    const err = validateStep();
    setLocalError(err);
    if (!err) setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  const addService = (name = "") =>
    setServices((list) => (list.some((s) => s.name === name && name) ? list : [...list, { name, price_info: "", duration_minutes: "", description: "" }]));

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">{heading}</h1>
        <p className="mt-1 text-muted-foreground">
          Je genauer Ihre Angaben, desto besser kann der Assistent Ihre Kunden beraten. Alles lässt sich später ändern.
        </p>
      </div>

      <ol className="flex gap-1.5" aria-label="Fortschritt">
        {STEPS.map((label, i) => (
          <li key={label} className="flex-1">
            <div className={cn("h-1.5 rounded-full", i <= step ? "bg-primary" : "bg-border")} />
            <span className={cn("mt-1.5 hidden text-xs sm:block", i === step ? "font-medium text-foreground" : "text-muted-foreground")}>{label}</span>
          </li>
        ))}
      </ol>

      <Card className="animate-fade-up" key={step}>
        <CardHeader>
          <CardTitle className="text-lg">
            Schritt {step + 1}: {STEPS[step]}
          </CardTitle>
          <CardDescription>
            {
              [
                "Welche Dienstleistungen bieten Sie an? Preise nur angeben, wenn der Assistent sie nennen darf.",
                "In welchem Gebiet arbeiten Sie und welche Telefonnummer soll angezeigt werden?",
                "Wann sind Sie erreichbar? Diese Zeiten nutzt auch der Terminassistent.",
                "Was bieten Sie nicht an und wann soll ein Mensch übernehmen?",
                "Welche Fragen stellen Kunden häufig? Der Assistent antwortet genau mit Ihren Antworten.",
                "Wie soll sich Ihr Assistent vorstellen?",
              ][step]
            }
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          {step === 0 && (
            <>
              <div className="flex flex-wrap gap-2">
                {SERVICE_SUGGESTIONS.map((s) => {
                  const active = services.some((x) => x.name === s);
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => (active ? setServices((l) => l.filter((x) => x.name !== s)) : addService(s))}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-sm transition-colors",
                        active ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted",
                      )}
                    >
                      {active && <Check className="mr-1 inline size-3.5" />}
                      {s}
                    </button>
                  );
                })}
              </div>
              {services.map((s, i) => (
                <div key={i} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_12rem_7rem_auto] sm:items-end">
                  <Field label="Leistung" htmlFor={`svc-${i}`}>
                    <Input id={`svc-${i}`} value={s.name} onChange={(e) => setServices((l) => l.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  </Field>
                  <Field label="Preisangabe" htmlFor={`svc-price-${i}`} optional>
                    <Input
                      id={`svc-price-${i}`}
                      placeholder="z. B. ab 890 € zzgl. Material"
                      value={s.price_info}
                      onChange={(e) => setServices((l) => l.map((x, j) => (j === i ? { ...x, price_info: e.target.value } : x)))}
                    />
                  </Field>
                  <Field label="Dauer (Min.)" htmlFor={`svc-dur-${i}`} optional>
                    <Input
                      id={`svc-dur-${i}`}
                      type="number"
                      min={15}
                      step={15}
                      value={s.duration_minutes}
                      onChange={(e) => setServices((l) => l.map((x, j) => (j === i ? { ...x, duration_minutes: e.target.value } : x)))}
                    />
                  </Field>
                  <Button type="button" variant="ghost" size="icon" aria-label="Leistung entfernen" onClick={() => setServices((l) => l.filter((_, j) => j !== i))}>
                    <Trash2 />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" onClick={() => addService()}>
                <Plus /> Eigene Leistung hinzufügen
              </Button>
            </>
          )}

          {step === 1 && (
            <>
              <Field label="Einsatzgebiet" htmlFor="service_area" hint="Orte, Landkreise oder Umkreis – so wie Sie es Kunden erklären würden.">
                <Textarea id="service_area" value={serviceArea} onChange={(e) => setServiceArea(e.target.value)} />
              </Field>
              <Field label="Telefonnummer für Kunden" htmlFor="display_phone">
                <Input id="display_phone" type="tel" value={displayPhone} onChange={(e) => setDisplayPhone(e.target.value)} />
              </Field>
            </>
          )}

          {step === 2 && <OpeningHoursEditor value={hours} onChange={setHours} />}

          {step === 3 && (
            <>
              <Field label="Leistungen, die Sie nicht anbieten" htmlFor="excluded" optional hint="z. B. keine Arbeiten an Gasleitungen, keine Aufträge unter 1 Stunde">
                <Textarea id="excluded" value={excluded} onChange={(e) => setExcluded(e.target.value)} />
              </Field>
              <Field label="Wann soll an einen Mitarbeiter übergeben werden?" htmlFor="escalation">
                <Textarea id="escalation" value={escalation} onChange={(e) => setEscalation(e.target.value)} />
              </Field>
              <Field
                label="Hinweis für Notfälle"
                htmlFor="emergency"
                optional
                hint="z. B. Notdienstnummer. Bei Gefahr verweist der Assistent immer zusätzlich auf den Notruf 112."
              >
                <Textarea id="emergency" value={emergency} onChange={(e) => setEmergency(e.target.value)} />
              </Field>
            </>
          )}

          {step === 4 && (
            <>
              <div className="flex flex-wrap gap-2">
                {FAQ_SUGGESTIONS.filter((q) => !faqs.some((f) => f.question === q)).map((q) => (
                  <button key={q} type="button" onClick={() => setFaqs((l) => [...l, { question: q, answer: "" }])} className="rounded-full border bg-background px-3 py-1.5 text-sm hover:bg-muted">
                    <Plus className="mr-1 inline size-3.5" />
                    {q}
                  </button>
                ))}
              </div>
              {faqs.map((f, i) => (
                <div key={i} className="grid gap-3 rounded-lg border p-3">
                  <div className="flex items-end gap-2">
                    <Field label="Frage" htmlFor={`faq-q-${i}`} className="flex-1">
                      <Input id={`faq-q-${i}`} value={f.question} onChange={(e) => setFaqs((l) => l.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} />
                    </Field>
                    <Button type="button" variant="ghost" size="icon" aria-label="Frage entfernen" onClick={() => setFaqs((l) => l.filter((_, j) => j !== i))}>
                      <Trash2 />
                    </Button>
                  </div>
                  <Field label="Ihre Antwort" htmlFor={`faq-a-${i}`}>
                    <Textarea id={`faq-a-${i}`} value={f.answer} onChange={(e) => setFaqs((l) => l.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))} />
                  </Field>
                </div>
              ))}
              <Button type="button" variant="outline" onClick={() => setFaqs((l) => [...l, { question: "", answer: "" }])}>
                <Plus /> Eigene Frage hinzufügen
              </Button>
              <p className="text-xs text-muted-foreground">Fragen ohne Antwort werden nicht übernommen.</p>
            </>
          )}

          {step === 5 && (
            <>
              <Field label="Name des Assistenten" htmlFor="assistant_name">
                <Input id="assistant_name" value={assistantName} onChange={(e) => setAssistantName(e.target.value)} />
              </Field>
              <Field label="Begrüßung im Chat" htmlFor="greeting">
                <Textarea id="greeting" value={greeting} onChange={(e) => setGreeting(e.target.value)} />
              </Field>
              <div className="rounded-lg bg-info-soft p-4 text-sm text-navy-900">
                <p className="font-medium">So arbeitet Ihr Assistent</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>Er nutzt ausschließlich Ihre Angaben – keine erfundenen Preise oder Termine.</li>
                  <li>Er macht keine verbindlichen Preiszusagen.</li>
                  <li>Bei Beschwerden und Notfällen übergibt er an Ihr Team.</li>
                  <li>Sie können jede Unterhaltung jederzeit selbst übernehmen.</li>
                </ul>
              </div>
            </>
          )}

          {localError && <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-destructive">{localError}</p>}
          <FormMessage state={state} />
          {state.fieldErrors && (
            <ul className="list-disc pl-5 text-xs text-destructive">
              {Object.entries(state.fieldErrors).map(([k, v]) => (
                <li key={k}>{v}</li>
              ))}
            </ul>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <Button type="button" variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
              <ArrowLeft /> Zurück
            </Button>
            {step < STEPS.length - 1 ? (
              <Button type="button" onClick={next}>
                Weiter <ArrowRight />
              </Button>
            ) : (
              <form action={action}>
                <input type="hidden" name="payload" value={payload} />
                {Object.entries(hiddenFields).map(([name, value]) => (
                  <input key={name} type="hidden" name={name} value={value} />
                ))}
                <SubmitButton pendingText="Assistent wird erstellt …">
                  <Check /> Assistent erstellen
                </SubmitButton>
              </form>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
