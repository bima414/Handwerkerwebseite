import { requireAdmin } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/service";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { formatDateTime } from "@/lib/format";
import { updateTicket } from "../actions";

export const metadata = { title: "Support" };

const STATUS: Record<string, string> = { open: "Offen", in_progress: "In Bearbeitung", resolved: "Gelöst", closed: "Geschlossen" };

export default async function AdminSupport({ searchParams }: { searchParams: Promise<{ alle?: string }> }) {
  await requireAdmin();
  const { alle } = await searchParams;
  let q = createServiceClient().from("support_tickets").select("*, business:businesses(id, name)").order("created_at", { ascending: false }).limit(100);
  if (!alle) q = q.in("status", ["open", "in_progress"]);
  const { data: tickets } = await q;
  return (
    <>
      <div className="mb-6 flex items-end justify-between">
        <h1 className="text-2xl font-semibold">Supporttickets</h1>
        <a href={alle ? "/admin/support" : "/admin/support?alle=1"} className="text-sm underline">
          {alle ? "Nur offene" : "Alle anzeigen"}
        </a>
      </div>
      <div className="space-y-4">
        {(tickets ?? []).length === 0 && <p className="text-sm text-muted-foreground">Keine Tickets.</p>}
        {(tickets ?? []).map((t) => (
          <Card key={t.id}>
            <CardContent className="grid gap-3 pt-6 lg:grid-cols-[1fr_320px]">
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
