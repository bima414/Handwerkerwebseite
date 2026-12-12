import type { Metadata } from "next";
import { Bot, Eye, EyeOff, Trash2 } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { integrations, serverEnv } from "@/lib/env";
import { PageHeader } from "@/components/dashboard/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AssistantForm, DocumentForm, DOC_KINDS, EditableDocument, EditableService, EmbedCode, ServiceForm, TestChat, WidgetForm } from "../forms";
import { deleteDocument, deleteService, toggleDocument } from "../actions";

export const metadata: Metadata = { title: "KI-Mitarbeiter" };

export default async function AssistantPage() {
  const ctx = await requireBusiness();
  const supabase = await createClient();
  const bid = ctx.business.id;
  const canEdit = ctx.role !== "staff";
  const [{ data: settings }, { data: services }, { data: docs }, { data: numbers }] = await Promise.all([
    supabase.from("business_settings").select("*").eq("business_id", bid).single(),
    supabase.from("services").select("*").eq("business_id", bid).order("name"),
    supabase.from("knowledge_documents").select("*").eq("business_id", bid).order("kind").order("created_at"),
    supabase.from("channel_numbers").select("id, channel, display_number, external_id, is_active").eq("business_id", bid).order("created_at"),
  ]);
  const phoneNumbers = (numbers ?? []).filter((n) => n.channel === "phone" && n.is_active);
  const whatsappNumbers = (numbers ?? []).filter((n) => n.channel === "whatsapp" && n.is_active);
  if (!settings) return null;
  const aiConfigured = integrations.aiConfigured();
  const embed = `<script\n  src="${serverEnv.appUrl}/widget.js"\n  data-business-id="${ctx.business.public_id}"\n  async>\n</script>`;
  const buttonCode = `<a href="#chat" data-handwerkai-open>Anfrage stellen</a>`;
  const chatLink = ctx.business.website ? `${ctx.business.website.replace(/#.*$/, "")}#chat` : null;

  return (
    <>
      <PageHeader title="KI-Mitarbeiter" description="Konfigurieren Sie, was Ihr digitaler Assistent weiß und wie er arbeitet." />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Badge variant={aiConfigured ? "success" : "warning"}>
          <Bot className="size-3" /> KI {aiConfigured ? "aktiv" : "nicht eingerichtet"}
        </Badge>
        <Badge variant={settings.widget_enabled ? "success" : "outline"}>Widget {settings.widget_enabled ? "aktiv" : "deaktiviert"}</Badge>
      </div>
      {!aiConfigured && (
        <Alert variant="warning" className="mb-6">
          <div>
            Auf dieser Installation ist noch kein KI-Anbieter konfiguriert (AI_PROVIDER / ANTHROPIC_API_KEY). Das Widget nimmt Anfragen trotzdem entgegen und leitet sie an Sie weiter –
            es gibt aber keine KI-Antworten vor.
          </div>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid content-start gap-6">
          {canEdit && (
            <Card>
              <CardHeader>
                <CardTitle>Grundeinstellungen</CardTitle>
                <CardDescription>Was der Assistent über Ihren Betrieb sagt und wann er an Sie übergibt.</CardDescription>
              </CardHeader>
              <CardContent>
                <AssistantForm settings={settings} advanced={ctx.can("advanced_ai")} />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Leistungen</CardTitle>
              <CardDescription>Nur Preise, die hier stehen, darf der Assistent nennen – immer als unverbindlicher Richtwert.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              {services?.map((s) => (
                <div key={s.id} className="rounded-lg border p-3">
                  {canEdit ? (
                    <EditableService service={s}>
                      <ServiceSummary s={s} />
                    </EditableService>
                  ) : (
                    <ServiceSummary s={s} />
                  )}
                  {canEdit && (
                    <form action={deleteService} className="mt-1">
                      <input type="hidden" name="id" value={s.id} />
                      <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground">
                        <Trash2 /> Entfernen
                      </Button>
                    </form>
                  )}
                </div>
              ))}
              {canEdit && <ServiceForm />}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Wissensbasis</CardTitle>
              <CardDescription>Häufige Fragen, Preislisten und Hinweise. Nur freigegebene Einträge nutzt der Assistent.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              {docs?.map((d) => (
                <div key={d.id} className={`rounded-lg border p-3 ${d.is_published ? "" : "opacity-60"}`}>
                  {canEdit ? (
                    <EditableDocument doc={d}>
                      <DocSummary d={d} />
                    </EditableDocument>
                  ) : (
                    <DocSummary d={d} />
                  )}
                  {canEdit && (
                    <div className="mt-1 flex gap-1">
                      <form action={toggleDocument}>
                        <input type="hidden" name="id" value={d.id} />
                        <input type="hidden" name="publish" value={String(!d.is_published)} />
                        <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground">
                          {d.is_published ? <EyeOff /> : <Eye />} {d.is_published ? "Zurückziehen" : "Freigeben"}
                        </Button>
                      </form>
                      <form action={deleteDocument}>
                        <input type="hidden" name="id" value={d.id} />
                        <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground">
                          <Trash2 /> Löschen
                        </Button>
                      </form>
                    </div>
                  )}
                </div>
              ))}
              {canEdit && <DocumentForm />}
            </CardContent>
          </Card>
        </div>

        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Assistent testen</CardTitle>
              <CardDescription>Gleiche Logik wie im Widget. Es werden keine Kundendaten gespeichert.</CardDescription>
            </CardHeader>
            <CardContent>
              <TestChat aiConfigured={aiConfigured} />
            </CardContent>
          </Card>
          <Card id="telefon">
            <CardHeader>
              <CardTitle>Telefon und WhatsApp</CardTitle>
              <CardDescription>Der KI-Mitarbeiter nimmt Anrufe an, wenn Sie nicht rangehen, und beantwortet WhatsApp-Nachrichten. Anfragen landen hier im Dashboard.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              {phoneNumbers.length === 0 && whatsappNumbers.length === 0 ? (
                <p className="text-muted-foreground">Noch nicht eingerichtet. Wir richten Telefon und WhatsApp für Sie ein, wenn Ihr Tarif es enthält.</p>
              ) : null}
              {phoneNumbers.map((n) => {
                const target = n.external_id.replace(/\s/g, "");
                return (
                  <div key={n.id} className="grid gap-1">
                    <p className="font-medium">KI-Telefonnummer: {n.display_number || n.external_id}</p>
                    <p className="text-muted-foreground">
                      Stellen Sie an Ihrem Telefon eine Rufumleitung bei Nichtannahme auf diese Nummer ein. Ihre Kunden rufen weiter Ihre gewohnte Nummer an.
                    </p>
                    <p className="text-muted-foreground">
                      Handy: Wählen Sie <code className="rounded bg-muted px-1">**61*{target}*11*20#</code> und drücken Sie die Anruftaste (Umleitung nach 20 Sekunden). Ausschalten mit{" "}
                      <code className="rounded bg-muted px-1">##61#</code>. Festnetz: im Router (z. B. Rufumleitung „bei Nichtmelden“) oder beim Telefonanbieter.
                    </p>
                  </div>
                );
              })}
              {whatsappNumbers.map((n) => (
                <p key={n.id} className="font-medium">
                  WhatsApp aktiv{n.display_number ? ` unter ${n.display_number}` : ""}
                </p>
              ))}
            </CardContent>
          </Card>
          <Card id="widget">
            <CardHeader>
              <CardTitle>Chatwidget einbinden</CardTitle>
              <CardDescription>Fügen Sie diesen Code vor &lt;/body&gt; Ihrer Webseite ein. WordPress: z. B. über ein Plugin für Header-/Footer-Code.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6">
              <EmbedCode code={embed} />
              <p className="text-xs text-muted-foreground">
                Die ID <code className="rounded bg-muted px-1">{ctx.business.public_id}</code> ist öffentlich und kein Passwort.
              </p>
              <div className="grid gap-2 text-sm">
                <p className="font-medium">Eigener Knopf auf Ihrer Webseite</p>
                <p className="text-muted-foreground">Jeder Knopf oder Link mit diesem Merkmal öffnet den Chat:</p>
                <EmbedCode code={buttonCode} />
              </div>
              <div className="grid gap-2 text-sm" id="google">
                <p className="font-medium">Mit Ihrem Google-Unternehmensprofil verknüpfen</p>
                <p className="text-muted-foreground">
                  Viele Kunden finden Handwerker über Google Maps. Dieser Link öffnet Ihre Webseite mit offenem Chat und eignet sich als Terminlink im Profil:
                </p>
                {chatLink ? <EmbedCode code={chatLink} /> : <p className="text-warning">Bitte zuerst unter Einstellungen Ihre Website eintragen.</p>}
                <ol className="ml-5 list-decimal space-y-1 text-muted-foreground">
                  <li>Google Maps oder die Google-Suche mit dem Konto öffnen, das Ihr Unternehmensprofil verwaltet, und „Profil bearbeiten“ wählen.</li>
                  <li>Unter „Buchungen“ bzw. „Termin vereinbaren“ auf „Link hinzufügen“ tippen, den Link einfügen und speichern.</li>
                  <li>Google prüft die Änderung, bis sie sichtbar ist, kann es einige Tage dauern.</li>
                </ol>
              </div>
              {canEdit && (
                <WidgetForm
                  values={{
                    brand_color: ctx.business.brand_color,
                    logo_url: ctx.business.logo_url,
                    privacy_policy_url: settings.privacy_policy_url,
                    widget_allowed_origins: settings.widget_allowed_origins,
                    widget_enabled: settings.widget_enabled,
                  }}
                />
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

function ServiceSummary({ s }: { s: { name: string; description: string; price_info: string | null; duration_minutes: number | null; is_active: boolean } }) {
  return (
    <div className="text-sm">
      <p className="font-medium">
        {s.name} {!s.is_active && <Badge variant="outline">inaktiv</Badge>}
      </p>
      {s.description && <p className="text-muted-foreground">{s.description}</p>}
      <p className="mt-1 text-xs text-muted-foreground">
        {s.price_info ? `Preisangabe: ${s.price_info}` : "Kein Preis – der Assistent verweist auf ein individuelles Angebot"}
        {s.duration_minutes ? ` · ${s.duration_minutes} Min.` : ""}
      </p>
    </div>
  );
}

function DocSummary({ d }: { d: { kind: string; title: string; content: string; is_published: boolean } }) {
  return (
    <div className="text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="info">{DOC_KINDS[d.kind as keyof typeof DOC_KINDS] ?? d.kind}</Badge>
        {!d.is_published && <Badge variant="outline">nicht freigegeben</Badge>}
      </div>
      <p className="mt-1 font-medium">{d.title}</p>
      <p className="line-clamp-3 whitespace-pre-wrap text-muted-foreground">{d.content}</p>
    </div>
  );
}
