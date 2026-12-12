import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/service";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BUSINESS_STATUS, formatDate, formatDateTime, daysAgoIso } from "@/lib/format";
import { SUBSCRIPTION_STATUS_LABEL } from "@/lib/billing/features";
import { approveBusiness, deleteChannelNumber, toggleChannelNumber, unsuspendBusiness } from "../../actions";
import { ChannelNumberForm, SubscriptionForm, SuspendForm } from "../../forms";
import { InviteForm } from "../../einrichtung-forms";
import { EmbedCode } from "@/app/dashboard/ki-mitarbeiter/forms";
import { serverEnv } from "@/lib/env";

export const metadata = { title: "Betrieb" };

export default async function AdminBetrieb({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ eingerichtet?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const { eingerichtet } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = createServiceClient();
  const since30 = daysAgoIso(30);
  const [{ data: b }, { data: sub }, { data: plans }, leads, convs, customers, { data: ai }, { data: activity }, { data: members }, { data: numbers }] = await Promise.all([
    db.from("businesses").select("*").eq("id", id).maybeSingle(),
    db.from("subscriptions").select("*").eq("business_id", id).maybeSingle(),
    db.from("plans").select("id, name").order("sort_order"),
    db.from("leads").select("id", { count: "exact", head: true }).eq("business_id", id),
    db.from("conversations").select("id", { count: "exact", head: true }).eq("business_id", id).gte("created_at", since30),
    db.from("customers").select("id", { count: "exact", head: true }).eq("business_id", id),
    db.from("ai_usage").select("input_tokens, output_tokens, outcome").eq("business_id", id).gte("created_at", since30).limit(50_000),
    db.from("activity_logs").select("id, action, actor_type, created_at").eq("business_id", id).order("created_at", { ascending: false }).limit(20),
    db.from("business_members").select("role, user:users(full_name)").eq("business_id", id),
    db.from("channel_numbers").select("id, channel, external_id, display_number, is_active").eq("business_id", id).order("created_at"),
  ]);
  if (!b) notFound();
  const [{ data: duplicates }, { data: invites }] = await Promise.all([
    db.rpc("business_duplicates", { p_business_id: id }),
    db.rpc("owner_invite_status", { p_business_id: id }),
  ]);
  const invite = invites?.[0] ?? null;
  const embed = `<script\n  src="${serverEnv.appUrl}/widget.js"\n  data-business-id="${b.public_id}"\n  async>\n</script>`;
  const tokens = (ai ?? []).reduce((s, r) => s + r.input_tokens + r.output_tokens, 0);

  return (
    <>
      <Link href="/admin/betriebe" className="text-sm text-muted-foreground hover:text-foreground">
        ← Alle Betriebe
      </Link>
      <div className="mt-2 mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{b.name}</h1>
        <Badge variant={BUSINESS_STATUS[b.status].variant}>{BUSINESS_STATUS[b.status].label}</Badge>
      </div>
      <p className="mb-6 rounded-lg bg-info-soft px-4 py-2 text-xs text-navy-900">
        Datenschutz: Der Admin-Bereich zeigt nur Betriebs- und Nutzungsdaten, keine Chat- oder Kundeninhalte. Jede Änderung wird protokolliert.
      </p>
      {duplicates && duplicates.length > 0 && (
        <Card className="mb-6 border-warning" data-testid="duplicates">
          <CardHeader>
            <CardTitle>Mögliche Doppelanmeldung</CardTitle>
            <CardDescription>Diese Betriebe haben gleiche Angaben. Bitte vor der Freischaltung prüfen.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 text-sm">
              {duplicates.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-2">
                  <Link href={`/admin/betriebe/${d.id}`} className="font-medium hover:underline">
                    {d.name}
                  </Link>
                  <Badge variant={BUSINESS_STATUS[d.status].variant}>{BUSINESS_STATUS[d.status].label}</Badge>
                  <span className="text-muted-foreground">{d.reasons.join(", ")}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <Card className="mb-6" id="einrichtung" data-testid="setup-card">
        <CardHeader>
          <CardTitle>Einrichtung für den Kunden</CardTitle>
          <CardDescription>
            {eingerichtet ? "KI-Mitarbeiter eingerichtet. Jetzt Einladungslink und Widget-Code an den Inhaber schicken." : "Stand der Einrichtung."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 text-sm">
          <ol className="grid gap-1.5">
            <li>✓ Betrieb und Inhaber-Konto angelegt</li>
            <li>
              {b.onboarding_completed_at ? (
                "✓ KI-Mitarbeiter eingerichtet"
              ) : (
                <>
                  ○ KI-Mitarbeiter noch nicht eingerichtet.{" "}
                  <Link href={`/admin/betriebe/${b.id}/einrichten`} className="font-medium underline">
                    Jetzt einrichten
                  </Link>
                </>
              )}
            </li>
            <li data-testid="invite-status">
              {!invite
                ? "○ Noch kein Einladungslink erstellt"
                : invite.used_at
                  ? `✓ Inhaber hat die Einladung am ${formatDateTime(invite.used_at)} angenommen`
                  : invite.revoked_at || new Date(invite.expires_at) < new Date()
                    ? "○ Letzter Einladungslink abgelaufen oder ersetzt"
                    : `○ Einladungslink offen, gültig bis ${formatDateTime(invite.expires_at)}`}
            </li>
          </ol>
          {!invite?.used_at && <InviteForm businessId={b.id} hasInvite={Boolean(invite)} />}
          <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning" data-testid="setup-reminder">
            Dem Inhaber sagen: Aufträge erscheinen im Monatsbericht nur, wenn er die Anfrage auf „Abgeschlossen“ setzt oder einen Auftragswert
            einträgt. Sonst zeigt der Bericht 0 Aufträge.
          </p>
          <div className="grid gap-2">
            <p className="font-medium">Widget-Code für die Webseite ({b.website_domain ?? "keine Domain"})</p>
            <EmbedCode code={embed} />
          </div>
        </CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Stammdaten</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-[140px_1fr] gap-y-1 text-sm">
            <span className="text-muted-foreground">Ansprechpartner</span>
            <span>{b.contact_name}</span>
            <span className="text-muted-foreground">E-Mail</span>
            <span>{b.email}</span>
            <span className="text-muted-foreground">Telefon</span>
            <span>{b.phone}</span>
            <span className="text-muted-foreground">Adresse</span>
            <span>
              {b.street}, {b.postal_code} {b.city}
            </span>
            <span className="text-muted-foreground">Webseite</span>
            <span>{b.website_domain ?? "–"}</span>
            <span className="text-muted-foreground">Öffentliche ID</span>
            <span className="font-mono text-xs">{b.public_id}</span>
            <span className="text-muted-foreground">Registriert</span>
            <span>{formatDate(b.created_at)}</span>
            <span className="text-muted-foreground">Mitglieder</span>
            <span>{(members ?? []).map((m) => `${m.user?.full_name ?? "?"} (${m.role})`).join(", ")}</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Nutzung</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-muted-foreground">Anfragen gesamt</p>
              <p className="text-xl font-semibold">{leads.count ?? 0}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Kunden</p>
              <p className="text-xl font-semibold">{customers.count ?? 0}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Chats (30 Tage)</p>
              <p className="text-xl font-semibold">{convs.count ?? 0}</p>
            </div>
            <div>
              <p className="text-muted-foreground">KI-Aufrufe (30 Tage)</p>
              <p className="text-xl font-semibold">{(ai ?? []).length}</p>
              <p className="text-xs text-muted-foreground">{tokens.toLocaleString("de-DE")} Tokens</p>
            </div>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Abonnement</CardTitle>
            <CardDescription>
              {sub ? `${sub.plan_id.toUpperCase()} · ${SUBSCRIPTION_STATUS_LABEL[sub.status] ?? sub.status}` : "Kein Abonnement"}
              {sub?.stripe_subscription_id && " · über Stripe verwaltet (Webhooks überschreiben manuelle Änderungen)"}
              {sub && (sub.card_verified_at ? ` · Karte bestätigt am ${formatDate(sub.card_verified_at)}` : " · Keine Karte hinterlegt")}
              {sub?.trial_denied_reason && ` · Testphase verweigert (${sub.trial_denied_reason === "card" ? "Karte" : "Webseite"} schon genutzt)`}
            </CardDescription>
          </CardHeader>
          {sub && (
            <CardContent>
              <SubscriptionForm id={b.id} plans={plans ?? []} current={sub} />
            </CardContent>
          )}
        </Card>
        {b.status === "pending" && (
          <Card className="border-primary">
            <CardHeader>
              <CardTitle>Freischaltung</CardTitle>
              <CardDescription>
                Der Betrieb hat sich registriert und sieht bis zur Freischaltung nur einen Wartehinweis. Vorher prüfen: echter Betrieb,
                Vertrag zur Auftragsverarbeitung abgeschlossen. Die Testphase (14 Tage) beginnt mit der Freischaltung.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form action={approveBusiness}>
                <input type="hidden" name="id" value={b.id} />
                <Button type="submit">Betrieb freischalten</Button>
              </form>
            </CardContent>
          </Card>
        )}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Telefon und WhatsApp</CardTitle>
            <CardDescription>
              Nummern, über die der KI-Mitarbeiter Anrufe und WhatsApp-Nachrichten für diesen Betrieb annimmt. Wirkt nur, wenn PHONE_PROVIDER bzw.
              WHATSAPP_PROVIDER eingeschaltet sind und der Tarif die Funktion enthält.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {(numbers ?? []).length > 0 && (
              <ul className="divide-y text-sm">
                {(numbers ?? []).map((n) => (
                  <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      {n.channel === "phone" ? "Telefon" : "WhatsApp"} · <span className="font-mono text-xs">{n.external_id}</span>
                      {n.display_number && n.display_number !== n.external_id && ` · ${n.display_number}`}
                    </span>
                    <span className="flex items-center gap-2">
                      <Badge variant={n.is_active ? "success" : "outline"}>{n.is_active ? "Aktiv" : "Aus"}</Badge>
                      <form action={toggleChannelNumber}>
                        <input type="hidden" name="id" value={n.id} />
                        <input type="hidden" name="active" value={n.is_active ? "false" : "true"} />
                        <Button type="submit" variant="outline" size="sm">
                          {n.is_active ? "Ausschalten" : "Einschalten"}
                        </Button>
                      </form>
                      <form action={deleteChannelNumber}>
                        <input type="hidden" name="id" value={n.id} />
                        <Button type="submit" variant="ghost" size="sm">
                          Entfernen
                        </Button>
                      </form>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <ChannelNumberForm businessId={b.id} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Sperrung</CardTitle>
            {b.suspended_reason && <CardDescription>Aktueller Grund: {b.suspended_reason}</CardDescription>}
          </CardHeader>
          <CardContent>
            {b.status === "suspended" ? (
              <form action={unsuspendBusiness}>
                <input type="hidden" name="id" value={b.id} />
                <Button type="submit">Sperre aufheben</Button>
              </form>
            ) : (
              <SuspendForm id={b.id} />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Aktivität</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {(activity ?? []).map((a) => (
                <li key={a.id} className="flex justify-between gap-2 py-1.5">
                  <span className="font-mono text-xs">{a.action}</span>
                  <span className="text-xs text-muted-foreground">
                    {a.actor_type} · {formatDateTime(a.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
