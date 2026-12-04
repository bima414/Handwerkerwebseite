import { requireAdmin } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/service";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { formatDateTime } from "@/lib/format";
import { closeContactRequest, updateTicket } from "../actions";

export const metadata = { title: "Support" };

const STATUS: Record<string, string> = { open: "Offen", in_progress: "In Bearbeitung", resolved: "Gelöst", closed: "Geschlossen" };

export default async function AdminSupport({ searchParams }: { searchParams: Promise<{ alle?: string }> }) {
  await requireAdmin();
  const { alle } = await searchParams;
  let q = createServiceClient().from("support_tickets").select("*, business:businesses(id, name)").order("created_at", { ascending: false }).limit(100);
  if (!alle) q = q.in("status", ["open", "in_progress"]);
  const [{ data: tickets }, { data: contacts }] = await Promise.all([
    q,
    createServiceClient().from("contact_requests").select("*").eq("status", "open").order("created_at", { ascending: false }).limit(100),
  ]);
  return (
    <>
      <div className="mb-6 flex items-end justify-between">
        <h1 className="text-2xl font-semibold">Supporttickets</h1>
        <a href={alle ? "/admin/support" : "/admin/support?alle=1"} className="text-sm underline">
          {alle ? "Nur offene" : "Alle anzeigen"}
        </a>
      </div>
      <h2 className="mb-3 text-lg font-semibold">Kontaktanfragen (Website)</h2>
      <div className="mb-10 space-y-3">
        {(contacts ?? []).length === 0 && <p className="text-sm text-muted-foreground">Keine offenen Kontaktanfragen.</p>}
        {(contacts ?? []).map((c) => (
          <Card key={c.id}>
            <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:justify-between">
              <div className="min-w-0">
                <p className="font-medium">
                  {c.name}
                  {c.company && ` · ${c.company}`} <span className="text-xs font-normal text-muted-foreground">({c.topic})</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {c.email}
                  {c.phone && ` · ${c.phone}`} · {formatDateTime(c.created_at)}
                </p>
                <p className="mt-2 whitespace-pre-line text-sm">{c.message}</p>
              </div>
              <form action={closeContactRequest}>
                <input type="hidden" name="id" value={c.id} />
                <Button type="submit" size="sm" variant="outline">
                  Erledigt
                </Button>
              </form>
            </CardContent>
          </Card>
        ))}
      </div>
      <h2 className="mb-3 text-lg font-semibold">Tickets von Betrieben</h2>
      <div className="space-y-4">
        {(tickets ?? []).length === 0 && <p className="text-sm text-muted-foreground">Keine Tickets.</p>}
        {(tickets ?? []).map((t) => (
          <Card key={t.id}>
            <CardContent className="grid grid-cols-1 gap-3 pt-6 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div>
                <p className="font-medium">{t.subject}</p>
                <p className="text-xs text-muted-foreground">
                  <a href={`/admin/betriebe/${t.business?.id}`} className="underline">
                    {t.business?.name}
                  </a>{" "}
                  · {formatDateTime(t.created_at)}
                </p>
                <p className="mt-2 whitespace-pre-line text-sm">{t.body}</p>
              </div>
              <form action={updateTicket} className="grid gap-2">
                <input type="hidden" name="id" value={t.id} />
                <NativeSelect name="status" defaultValue={t.status} aria-label="Status">
                  {Object.entries(STATUS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </NativeSelect>
                <Textarea name="admin_note" rows={3} defaultValue={t.admin_note ?? ""} placeholder="Antwort (für den Betrieb sichtbar)" aria-label="Antwort" />
                <Button type="submit" size="sm" className="justify-self-start">
                  Speichern
                </Button>
              </form>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
