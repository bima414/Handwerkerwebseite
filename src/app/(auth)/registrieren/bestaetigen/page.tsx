import { MailCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "E-Mail bestätigen" };

export default function ConfirmPage() {
  return (
    <Card className="w-full max-w-md text-center">
      <CardHeader className="items-center">
        <MailCheck className="size-10 text-primary" />
        <CardTitle className="text-xl">Bitte bestätigen Sie Ihre E-Mail-Adresse</CardTitle>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Wir haben Ihnen einen Bestätigungslink gesendet. Nach dem Klick auf den Link richten Sie Ihren KI-Mitarbeiter ein.
      </CardContent>
    </Card>
  );
}
