import { AlertTriangle } from "lucide-react";

/** Rahmen für Rechtstexte. Alle Texte sind Entwürfe und ausdrücklich nicht juristisch geprüft. */
export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="px-4 py-14 sm:px-6">
      <article className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-semibold">{title}</h1>
        <div className="mt-6 flex gap-3 rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm text-warning" role="note">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" />
          <p>
            <strong>Entwurf – nicht juristisch geprüft.</strong> Dieser Text ist eine unverbindliche Vorlage und muss vor dem produktiven Einsatz von einer Rechtsanwältin oder einem Rechtsanwalt
            geprüft und um die tatsächlichen Angaben (in eckigen Klammern) ergänzt werden.
          </p>
        </div>
        <div className="mt-8 space-y-4 leading-relaxed [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1">{children}</div>
      </article>
    </div>
  );
}
