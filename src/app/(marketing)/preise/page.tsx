import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { FEATURES, HIDDEN_FEATURES, type Feature } from "@/lib/billing/features";
import { formatEuro } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { CtaBand, PageHero, Section } from "@/components/marketing/sections";

export const metadata: Metadata = { title: "Preise", description: "Transparente Tarife für Handwerksbetriebe: Basic, Pro und Premium. 14 Tage kostenlos testen." };

export default async function PreisePage() {
  const supabase = await createClient();
  const { data: plans } = await supabase.from("plans").select("id, name, description, price_cents, features").eq("is_active", true).order("sort_order");
  return (
    <>
      <PageHero eyebrow="Preise" title="Faire Preise. Monatlich kündbar.">
        Starten Sie mit 14 Tagen kostenlosem Test im Pro-Umfang. In der Testphase wird nichts abgebucht. Danach wählen Sie den passenden Tarif.
      </PageHero>
      <Section>
        <div className="grid gap-6 md:grid-cols-3">
          {(plans ?? []).map((p) => {
            const highlight = p.id === "pro";
            return (
              <div key={p.id} className={`flex flex-col rounded-2xl border p-7 ${highlight ? "border-primary shadow-lg ring-1 ring-primary" : ""}`}>
                {highlight && <p className="mb-2 text-xs font-semibold tracking-wide text-accent-foreground uppercase">Empfohlen</p>}
                <h2 className="text-xl font-semibold">{p.name}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{p.description}</p>
                <p className="mt-5 text-4xl font-semibold">
                  {p.price_cents === null ? "Individuell" : formatEuro(p.price_cents)}
                  {p.price_cents !== null && <span className="text-base font-normal text-muted-foreground"> / Monat</span>}
                </p>
                <p className="text-xs text-muted-foreground">{p.price_cents === null ? "Preis nach Umfang" : "zzgl. gesetzl. MwSt."}</p>
                <ul className="my-6 flex-1 space-y-2 text-sm">
                  {p.features.filter((f) => !HIDDEN_FEATURES.includes(f as Feature)).map((f) => (
                    <li key={f} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-success" />
                      {FEATURES[f as Feature] ?? f}
                    </li>
                  ))}
                </ul>
                {p.price_cents === null ? (
                  <Button asChild variant="outline">
                    <Link href="/kontakt?betreff=premium">Angebot anfragen</Link>
                  </Button>
                ) : (
                  <Button asChild variant={highlight ? "default" : "outline"}>
                    <Link href="/registrieren">Kostenlos testen</Link>
                  </Button>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-8 text-center text-sm text-muted-foreground">
          Die Zahlungsabwicklung erfolgt über Stripe. Kündigung jederzeit zum Ende des Abrechnungsmonats. Alle Preise für gewerbliche Kunden (B2B).
        </p>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          Anbindung an Ihre Handwerkersoftware oder andere Sonderwünsche?{" "}
          <Link href="/kontakt?betreff=premium" className="underline underline-offset-4">
            Individuelles Angebot anfragen
          </Link>
        </p>
      </Section>
      <CtaBand />
    </>
  );
}
