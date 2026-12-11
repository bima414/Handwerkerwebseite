import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env";
import { PageHeader } from "@/components/dashboard/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { chatLink, missingForPublish, pagePath, suggestSlug } from "@/lib/business-page";
import { CopyField, PageForm, PublishForm, UnpublishForm, type PageValues } from "../forms";

export const metadata: Metadata = { title: "Betriebsseite" };

export default async function BetriebsseitePage() {
  const ctx = await requireBusiness();
  const canEdit = ctx.role === "owner" || ctx.role === "admin";
  const supabase = await createClient();
  const { data: page } = await supabase.from("business_pages").select("*").eq("business_id", ctx.business.id).maybeSingle();
  const appUrl = serverEnv.appUrl;
  const values: PageValues = page ?? {
    slug: suggestSlug(ctx.business.name, ctx.business.city),
    headline: "",
    about: "",
    show_opening_hours: true,
    legal_name: ctx.business.name,
    legal_representative: "",
    register_entry: "",
    vat_id: "",
    chamber: "",
    professional_title: "",
    google_profile_url: null,
  };
  const url = `${appUrl}${pagePath(values.slug)}`;
  const missing = missingForPublish(values, ctx.business);

  return (
    <>
      <PageHeader
        title="Betriebsseite"
        description="Eine einfache Seite für Ihren Betrieb mit Leistungen, Einzugsgebiet, Kontakt und Chat. Für Betriebe ohne eigene Website, oder als Ziel für Ihren Google-Eintrag."
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Card>
          <CardHeader>
            <CardTitle>Inhalt und Impressum</CardTitle>
            {!canEdit && <CardDescription>Nur Inhaber und Administratoren können die Seite bearbeiten.</CardDescription>}
          </CardHeader>
          <CardContent>
            <PageForm values={values} appUrl={appUrl} disabled={!canEdit} />
          </CardContent>
        </Card>

        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                Status
                <Badge variant={page?.published ? "success" : "outline"}>{page?.published ? "Öffentlich" : page ? "Nicht veröffentlicht" : "Noch nicht angelegt"}</Badge>
              </CardTitle>
              <CardDescription>
                {page?.published
                  ? "Die Seite ist für alle erreichbar. Änderungen sind nach dem Speichern sofort sichtbar."
                  : "Erst nach dem Veröffentlichen ist die Seite erreichbar. Bis dahin sieht sie niemand."}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              {page?.published && (
                <Button asChild variant="outline" className="justify-self-start">
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink /> Seite ansehen
                  </a>
                </Button>
              )}
              {canEdit && page && !page.published && <PublishForm missing={missing} />}
              {canEdit && page?.published && <UnpublishForm />}
              {!page && <p className="text-sm text-muted-foreground">Speichern Sie die Seite einmal, danach können Sie sie veröffentlichen.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Mit Google verknüpfen</CardTitle>
              <CardDescription>Die meisten Kunden finden Handwerker über Google Maps. So führt Ihr Google-Eintrag direkt zu Ihrer Seite und zum Chat.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 text-sm">
              <CopyField label="Website-Adresse" value={url} />
              <CopyField label="Link für Terminanfragen" value={chatLink(appUrl, values.slug)} />
              <ol className="ml-5 list-decimal space-y-2 text-muted-foreground">
                <li>Öffnen Sie Google Maps oder die Google-Suche mit dem Konto, das Ihr Unternehmensprofil verwaltet, und wählen Sie „Profil bearbeiten“.</li>
                <li>Wenn Sie keine eigene Website haben: Tragen Sie unter den Kontaktdaten die Website-Adresse ein.</li>
                <li>Unter „Buchungen“ bzw. „Termin vereinbaren“ mit „Link hinzufügen“ den Link für Terminanfragen eintragen und speichern. Er öffnet Ihre Seite mit dem Chat.</li>
                <li>Fügen Sie links unter „Google“ den Link zu Ihrem Google-Eintrag ein, damit Ihre Seite auf Ihre Bewertungen verweist.</li>
              </ol>
              <p className="text-xs text-muted-foreground">Google prüft Änderungen am Profil, bis sie sichtbar sind, kann es einige Tage dauern. Beide Links funktionieren erst, wenn die Seite veröffentlicht ist.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
