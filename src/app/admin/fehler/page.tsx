import { requireAdmin } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/service";
import { Card } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Fehlerprotokoll" };

export default async function AdminFehler() {
  await requireAdmin();
  const { data } = await createServiceClient().from("error_logs").select("*").order("created_at", { ascending: false }).limit(200);
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Fehlerprotokoll</h1>
      <Card className="overflow-x-auto py-0">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-muted text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2">Zeit</th>
              <th className="px-4 py-2">Quelle</th>
              <th className="px-4 py-2">Meldung</th>
              <th className="px-4 py-2">Kontext</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {(data ?? []).length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
                  Keine Fehler protokolliert.
                </td>
              </tr>
            )}
            {(data ?? []).map((e) => (
              <tr key={e.id} className="align-top">
                <td className="whitespace-nowrap px-4 py-2">{formatDateTime(e.created_at)}</td>
                <td className="px-4 py-2 font-mono text-xs">{e.source}</td>
                <td className="px-4 py-2">{e.message}</td>
                <td className="px-4 py-2 font-mono text-xs text-muted-foreground">
                  {e.business_id && <a href={`/admin/betriebe/${e.business_id}`} className="underline">Betrieb</a>} {JSON.stringify(e.context).slice(0, 200)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
