import { requireBusiness } from "@/lib/auth/dal";
import { PageHeader } from "@/components/dashboard/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { CustomerForm } from "../customer-form";

export const metadata = { title: "Kunde anlegen" };

export default async function NewCustomerPage() {
  await requireBusiness();
  return (
    <>
      <PageHeader title="Kunde anlegen" />
      <Card className="max-w-2xl">
        <CardContent>
          <CustomerForm />
        </CardContent>
      </Card>
    </>
  );
}
