import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Section({ className, children, id }: { className?: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className={cn("px-4 py-16 sm:px-6 sm:py-24", className)}>
      <div className="mx-auto max-w-6xl">{children}</div>
    </section>
  );
}

export function SectionHeading({ eyebrow, title, children, center }: { eyebrow?: string; title: string; children?: React.ReactNode; center?: boolean }) {
  return (
    <div className={cn("mb-10 max-w-2xl", center && "mx-auto text-center")}>
      {eyebrow && <p className="mb-2 text-sm font-semibold tracking-wide text-accent-foreground uppercase">{eyebrow}</p>}
      <h2 className="text-3xl font-semibold sm:text-4xl">{title}</h2>
      {children && <p className="mt-4 text-lg text-muted-foreground">{children}</p>}
    </div>
  );
}

export function PageHero({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: React.ReactNode }) {
  return (
    <section className="bg-navy-950 px-4 py-16 text-white sm:px-6 sm:py-20">
      <div className="mx-auto max-w-6xl">
        {eyebrow && <p className="mb-3 text-sm font-semibold tracking-wide text-highlight uppercase">{eyebrow}</p>}
        <h1 className="max-w-3xl text-4xl font-semibold text-white sm:text-5xl">{title}</h1>
        {children && <p className="mt-5 max-w-2xl text-lg text-white/75">{children}</p>}
      </div>
    </section>
  );
}

export function CtaBand() {
  return (
    <Section className="bg-navy-900 text-white">
      <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
        <div>
          <h2 className="text-3xl font-semibold text-white">Testen Sie Ihren digitalen Mitarbeiter 14 Tage kostenlos.</h2>
          <p className="mt-2 text-white/70">Keine Abbuchung in der Testphase. Geführte Einrichtung in wenigen Schritten.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg" className="bg-highlight text-navy-950 hover:bg-highlight/90">
            <Link href="/registrieren">Jetzt kostenlos testen</Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white">
            <Link href="/demo">Demo ansehen</Link>
          </Button>
        </div>
      </div>
    </Section>
  );
}
