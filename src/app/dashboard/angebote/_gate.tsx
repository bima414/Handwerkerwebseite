import Link from "next/link";
import { Lock } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";

export function PremiumGate({ title, feature }: { title: string; feature: string }) {
  return (
    <>
      <PageHeader title={title} />
      <EmptyState icon={<Lock />} title={`${feature} sind im Tarif Premium enthalten`}>
        <Button asChild className="mt-3">
          <Link href="/dashboard/abonnement">Tarife ansehen</Link>
        </Button>
      </EmptyState>
    </>
  );
}

export function DraftNotice() {
  return (
    <p className="rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning print:hidden">
      HandwerkAI erstellt Entwürfe als Arbeitshilfe. Preise, Mengen und rechtliche Angaben (z. B. Pflichtangaben nach § 14 UStG, Gewährleistung) prüfen Sie bitte selbst – vor jeder Freigabe.
      Es erfolgt keine rechtliche Prüfung durch HandwerkAI.
    </p>
  );
}
