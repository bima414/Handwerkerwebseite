"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3, Bot, CalendarDays, CreditCard, FileText, Inbox, LayoutDashboard, Loader2, Lock, Mail, Menu, MessagesSquare, Receipt, Settings, Smartphone, Star, Users, X,
} from "lucide-react";
import { DEMO_NAV_ITEMS, NAV_ITEMS } from "./nav-items";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

const ICONS = {
  layout: LayoutDashboard, bot: Bot, inbox: Inbox, users: Users, calendar: CalendarDays, messages: MessagesSquare,
  star: Star, file: FileText, receipt: Receipt, settings: Settings, card: CreditCard, chart: BarChart3, mail: Mail, phone: Smartphone,
} as const;

type Props = {
  lockedFeatures: string[];
  badges: Record<string, number>;
  /** Vorführmodus: nur die vier Bereiche zeigen. */
  demoMode?: boolean;
  /** Schalter für den Vorführmodus (nur im Musterbetrieb). */
  footer?: React.ReactNode;
};

/**
 * Sofortige Rückmeldung nach dem Klick, solange der Server die nächste Seite lädt:
 * Drehsymbol am angeklickten Menüpunkt und ein schmaler Balken am oberen Bildschirmrand.
 */
function PendingMark() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <>
      <Loader2 className="size-3.5 animate-spin text-white/70" aria-hidden />
      <span role="progressbar" aria-label="Seite wird geladen" className="fixed inset-x-0 top-0 z-[60] h-1 animate-pulse bg-highlight" />
    </>
  );
}

function NavList({ lockedFeatures, badges, demoMode, onSamePage }: Props & { onSamePage?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="grid gap-0.5" aria-label="Hauptnavigation">
      {(demoMode ? DEMO_NAV_ITEMS : NAV_ITEMS).map((item) => {
        const Icon = ICONS[item.icon as keyof typeof ICONS];
        const active = item.href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(item.href);
        const locked = item.feature && lockedFeatures.includes(item.feature);
        const badge = badges[item.href];
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={item.href === pathname ? onSamePage : undefined}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors md:py-2",
              active ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5 hover:text-white",
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span className="flex-1">{item.label}</span>
            <PendingMark />
            {locked && <Lock className="size-3.5 text-white/40" aria-label="Nicht im Tarif enthalten" />}
            {!!badge && <span className="rounded-full bg-highlight px-1.5 text-xs font-semibold text-navy-950">{badge > 99 ? "99+" : badge}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export function SidebarNav(props: Props) {
  return (
    <aside className={cn("hidden w-64 shrink-0 flex-col gap-6 bg-navy-900 px-3 py-5 lg:flex", props.footer && "lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto")}>
      <div className="px-3">
        <Logo inverted href="/dashboard" />
      </div>
      <NavList {...props} />
      {props.footer}
    </aside>
  );
}

export function MobileNav(props: Props) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  // Menü erst schließen, wenn die neue Seite da ist; bis dahin bleibt die Ladeanzeige am Menüpunkt sichtbar.
  const [openedAt, setOpenedAt] = useState(pathname);
  if (open && pathname !== openedAt) {
    setOpen(false);
    setOpenedAt(pathname);
  } else if (!open && pathname !== openedAt) {
    setOpenedAt(pathname);
  }
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);
  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex size-10 items-center justify-center rounded-md hover:bg-muted"
        aria-label="Menü öffnen"
        aria-expanded={open}
      >
        <Menu className="size-5" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-navy-950/50" onClick={() => setOpen(false)} />
          <div className="relative flex w-72 max-w-[85vw] flex-col gap-6 overflow-y-auto bg-navy-900 px-3 py-5 animate-fade-up">
            <div className="flex items-center justify-between px-3">
              <Logo inverted href="/dashboard" />
              <button type="button" onClick={() => setOpen(false)} className="text-white/70 hover:text-white" aria-label="Menü schließen">
                <X className="size-5" />
              </button>
            </div>
            <NavList {...props} onSamePage={() => setOpen(false)} />
            {props.footer}
          </div>
        </div>
      )}
    </div>
  );
}
