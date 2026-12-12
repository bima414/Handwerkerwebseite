import type { Metadata } from "next";
import Link from "next/link";
import { Lock, Star } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/dashboard/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import { GoogleReviewUrlForm } from "../google-url-form";

export const metadata: Metadata = { title: "Feedback" };

function Stars({ rating }: { rating: number }) {
  return (
    <span className="flex" aria-label={`${rating} von 5 Sternen`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={`size-4 ${i <= rating ? "fill-highlight text-highlight" : "text-border"}`} />
      ))}
    </span>
  );
}

export default async function FeedbackPage() {
  const ctx = await requireBusiness();
  if (!ctx.can("feedback")) {
    return (
      <>
        <PageHeader title="Feedback" />
        <EmptyState icon={<Lock />} title="Feedbackmanagement ist im Tarif Pro enthalten">
          <Button asChild className="mt-3">
            <Link href="/dashboard/abonnement">Tarif ansehen</Link>
          </Button>
        </EmptyState>
      </>
    );
  }
  const supabase = await createClient();
  const [{ data: items }, { data: settings }] = await Promise.all([
    supabase
      .from("feedback")
      .select("id, rating, comment, suggestion, submitted_at, requested_at, google_redirect_at, lead:leads(id, customer_name)")
      .eq("business_id", ctx.business.id)
      .order("requested_at", { ascending: false })
      .limit(200),
    supabase.from("business_settings").select("google_review_url").eq("business_id", ctx.business.id).single(),
  ]);
  const toGoogle = (items ?? []).filter((f) => f.google_redirect_at).length;
  const submitted = (items ?? []).filter((f) => f.submitted_at && f.rating);
  const avg = submitted.length ? submitted.reduce((s, f) => s + (f.rating ?? 0), 0) / submitted.length : null;

  return (
    <>
      <PageHeader title="Feedback" description="Rückmeldungen Ihrer Kunden, ungefiltert und unverändert." />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="py-4">
          <CardContent>
            <p className="text-xs text-muted-foreground">Durchschnitt</p>
            <p className="text-2xl font-semibold">{avg ? avg.toLocaleString("de-DE", { maximumFractionDigits: 1 }) : "–"}</p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent>
            <p className="text-xs text-muted-foreground">Bewertungen</p>
            <p className="text-2xl font-semibold">{submitted.length}</p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent>
            <p className="text-xs text-muted-foreground">Ausstehend</p>
            <p className="text-2xl font-semibold">{(items?.length ?? 0) - submitted.length}</p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent>
            <p className="text-xs text-muted-foreground">Zu Google weitergeklickt</p>
            <p className="text-2xl font-semibold" data-testid="stat-google">{toGoogle}</p>
          </CardContent>
        </Card>
      </div>
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Google-Bewertungen</CardTitle>
          <CardDescription>
            {settings?.google_review_url
              ? "Kunden sehen nach dem Feedback einen Knopf „Auf Google bewerten“. Ob sie dort tatsächlich eine Bewertung schreiben, zeigt Ihr Google-Unternehmensprofil."
              : "Hinterlegen Sie Ihren Bewertungslink, damit Kunden nach dem Feedback direkt zu Google weitergehen können."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <GoogleReviewUrlForm url={settings?.google_review_url ?? null} disabled={ctx.role === "staff"} />
        </CardContent>
      </Card>
      <p className="mb-4 text-sm text-muted-foreground">
        Feedback fragen Sie in einer abgeschlossenen Kundenanfrage an. Bewertungen können nicht bearbeitet oder gelöscht werden.
      </p>
      {items?.length ? (
        <ul className="grid gap-2">
          {items.map((f) => {
            const lead = f.lead as { id: string; customer_name: string } | null;
            return (
              <li key={f.id} className="rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-medium">{lead?.customer_name ?? "Kunde"}</span>
                  {f.submitted_at && f.rating ? <Stars rating={f.rating} /> : <Badge variant="outline">Ausstehend</Badge>}
                  {f.rating !== null && f.rating <= 2 && <Badge variant="danger">Negativ</Badge>}
                  {f.google_redirect_at && <Badge variant="outline">Zu Google</Badge>}
                  <span className="ml-auto text-xs text-muted-foreground">{formatDate(f.submitted_at ?? f.requested_at)}</span>
                </div>
                {f.comment && <p className="mt-2 text-sm whitespace-pre-wrap">{f.comment}</p>}
                {f.suggestion && <p className="mt-1 text-sm text-muted-foreground">Verbesserungsvorschlag: {f.suggestion}</p>}
                {lead && (
                  <Link href={`/dashboard/anfragen/${lead.id}`} className="mt-2 inline-block text-xs text-primary hover:underline">
                    Zur Anfrage
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={<Star />} title="Noch kein Feedback">
          Schließen Sie eine Anfrage ab und erstellen Sie dort einen Feedback-Link.
        </EmptyState>
      )}
    </>
  );
}
