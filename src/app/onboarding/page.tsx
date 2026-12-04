import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { parseOpeningHours } from "@/lib/scheduling/opening-hours";
import { OnboardingWizard } from "./wizard";

export const metadata: Metadata = { title: "KI-Mitarbeiter einrichten" };

export default async function OnboardingPage() {
  const ctx = await requireBusiness({ allowOnboarding: true });
  if (ctx.business.onboarding_completed_at) redirect("/dashboard");
  if (ctx.role === "staff") redirect("/dashboard");
  const supabase = await createClient();
  const { data: settings } = await supabase.from("business_settings").select("*").eq("business_id", ctx.business.id).single();

  return (
    <div className="min-h-screen bg-muted">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-4 py-5">
        <Logo href="/onboarding" />
        <span className="text-sm text-muted-foreground">{ctx.business.name}</span>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-16">
        <OnboardingWizard
          businessName={ctx.business.name}
          defaults={{
            display_phone: settings?.display_phone ?? ctx.business.phone ?? "",
            opening_hours: parseOpeningHours(settings?.opening_hours),
            city: ctx.business.city ?? "",
          }}
        />
      </main>
    </div>
  );
}
