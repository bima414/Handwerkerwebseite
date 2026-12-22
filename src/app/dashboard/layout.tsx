import type { Metadata } from "next";
import Link from "next/link";
import { Bell, LogOut } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { MobileNav, SidebarNav } from "@/components/dashboard/sidebar-nav";
import { DemoControls } from "@/components/dashboard/demo-controls";
import { NAV_ITEMS } from "@/components/dashboard/nav-items";
import { Badge } from "@/components/ui/badge";
import { trialDaysLeft, isSubscriptionUsable } from "@/lib/billing/features";
import { logout } from "@/app/(auth)/actions";

// Vom Home-Bildschirm geöffnet läuft das Dashboard wie eine App (Voraussetzung für Push auf iPhone/iPad).
export const metadata: Metadata = {
  appleWebApp: { capable: true, title: "HandwerkAI", statusBarStyle: "default" },
  icons: { apple: "/apple-touch-icon.png" },
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireBusiness();
  const supabase = await createClient();

  const [{ count: unread }, { count: newLeads }] = await Promise.all([
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("business_id", ctx.business.id).is("read_at", null),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("business_id", ctx.business.id).eq("status", "new"),
  ]);

  const locked = NAV_ITEMS.filter((i) => i.feature && !ctx.can(i.feature)).map((i) => i.feature!) as string[];
  const days = trialDaysLeft(ctx.subscription);
  const usable = isSubscriptionUsable(ctx.subscription);

  const nav = {
    lockedFeatures: locked,
    badges: { "/dashboard/anfragen": newLeads ?? 0 },
    demoMode: ctx.demoMode,
    footer: ctx.business.is_demo && ctx.role !== "staff" ? <DemoControls on={ctx.demoMode} /> : undefined,
  };

  return (
    <div className="flex min-h-screen bg-muted">
      <div className="contents print:hidden">
        <SidebarNav {...nav} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 print:hidden z-30 flex h-16 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <MobileNav {...nav} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{ctx.business.name}</p>
            <p className="truncate text-xs text-muted-foreground">{ctx.fullName || ctx.email}</p>
          </div>
          {ctx.business.is_demo && <Badge variant="outline" className="hidden sm:inline-flex">Beispieldaten</Badge>}
          {days !== null && (
            <Link href="/dashboard/abonnement" className="hidden sm:block">
              <Badge variant={days <= 3 ? "warning" : "info"}>Testphase: noch {days} {days === 1 ? "Tag" : "Tage"}</Badge>
            </Link>
          )}
          <Link href={ctx.demoMode ? "/dashboard/handy" : "/dashboard/nachrichten?tab=benachrichtigungen"} className="relative flex size-10 items-center justify-center rounded-md hover:bg-muted" aria-label={`Benachrichtigungen (${unread ?? 0} ungelesen)`}>
            <Bell className="size-5" />
            {!!unread && <span className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-highlight ring-2 ring-background" />}
          </Link>
          <form action={logout}>
            <button type="submit" className="flex size-10 items-center justify-center rounded-md hover:bg-muted" aria-label="Abmelden" title="Abmelden">
              <LogOut className="size-5" />
            </button>
          </form>
        </header>
        {!usable && (
          <div className="border-b border-warning/20 bg-warning-soft px-4 py-2.5 text-sm text-warning sm:px-6">
            Ihr Abonnement ist nicht aktiv. Der KI-Assistent und das Chatwidget sind pausiert.{" "}
            <Link href="/dashboard/abonnement" className="font-semibold underline">
              Tarif wählen
            </Link>
          </div>
        )}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
