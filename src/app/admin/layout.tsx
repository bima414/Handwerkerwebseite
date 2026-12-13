import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { Logo } from "@/components/brand/logo";
import { logout } from "@/app/(auth)/actions";
import { isAdminMfaRequired } from "@/lib/auth/admin-access";

export const metadata: Metadata = { title: { default: "Plattform-Admin", template: "%s · Admin · HandwerkAI" }, robots: { index: false } };

const NAV = [
  { href: "/admin", label: "Übersicht" },
  { href: "/admin/betriebe", label: "Betriebe" },
  { href: "/admin/tarife", label: "Tarife" },
  { href: "/admin/support", label: "Support" },
  { href: "/admin/fehler", label: "Fehlerprotokoll" },
  { href: "/mfa?next=/admin", label: "Zweiter Faktor" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  return (
    <div className="min-h-screen bg-muted">
      <header className="border-b bg-navy-950 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <div className="flex items-center gap-2">
            <Logo inverted />
            <span className="rounded bg-highlight px-1.5 py-0.5 text-xs font-semibold text-navy-950">ADMIN</span>
          </div>
          <nav className="flex flex-1 flex-wrap gap-1 text-sm">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="rounded-md px-3 py-1.5 text-white/80 hover:bg-white/10 hover:text-white">
                {n.label}
              </Link>
            ))}
          </nav>
          <span className="text-xs text-white/60">{user.email}</span>
          <form action={logout}>
            <button className="text-sm text-white/80 hover:text-white">Abmelden</button>
          </form>
        </div>
      </header>
      {!isAdminMfaRequired() && (
        <p role="alert" className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
          Zweiter Faktor ist für den Admin-Bereich abgeschaltet (ADMIN_MFA_REQUIRED=false). Nur für Staging, vor dem Livegang entfernen.
        </p>
      )}
      <main className="mx-auto max-w-7xl px-4 py-8">{children}</main>
    </div>
  );
}
