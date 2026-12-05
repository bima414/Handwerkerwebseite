import type { Metadata } from "next";
import { requireBusiness } from "@/lib/auth/dal";
import { PageHeader } from "@/components/dashboard/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { NewLeadForm } from "./form";

export const metadata: Metadata = { title: "Anfrage erfassen" };

export default async function NewLeadPage() {
  await requireBusiness();
  return (
    <>
      <PageHeader title="Anfrage erfassen" description="Zum Beispiel nach einem Telefonat." />
      <Card className="max-w-2xl">
        <CardContent>
          <NewLeadForm />
        </CardContent>
      </Card>
    </>
  );
}
