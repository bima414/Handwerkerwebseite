import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/service";
import { parseOpeningHours } from "@/lib/scheduling/opening-hours";
import { OnboardingWizard } from "@/app/onboarding/wizard";
import { completeOnboardingForCustomer } from "../../../einrichtung";

export const metadata = { title: "KI-Mitarbeiter einrichten" };

export default async function EinrichtenPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = createServiceClient();
  const [{ data: b }, { data: settings }] = await Promise.all([
    db.from("businesses").select("id, name, phone, city, onboarding_completed_at").eq("id", id).maybeSingle(),
    db.from("business_settings").select("display_phone, opening_hours").eq("business_id", id).maybeSingle(),
  ]);
  if (!b) notFound();
  if (b.onboarding_completed_at) redirect(`/admin/betriebe/${id}#einrichtung`);
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/admin/betriebe/${id}`} className="text-sm text-muted-foreground hover:text-foreground">
        ← {b.name}
      </Link>
      <p className="mt-2 mb-4 rounded-lg bg-info-soft px-4 py-2 text-xs text-navy-900">
        Schritt 2 von 3. Die Angaben gemeinsam mit dem Inhaber ausfüllen. Er kann alles später im Dashboard ändern.
      </p>
      <OnboardingWizard
        businessName={b.name}
        heading={`KI-Mitarbeiter für ${b.name} einrichten`}
        action={completeOnboardingForCustomer}
        hiddenFields={{ business_id: b.id }}
        defaults={{
          display_phone: settings?.display_phone ?? b.phone ?? "",
          opening_hours: parseOpeningHours(settings?.opening_hours),
          city: b.city ?? "",
        }}
      />
    </div>
  );
}
