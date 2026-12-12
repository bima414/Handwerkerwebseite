import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AcceptInviteForm } from "./form";

export const metadata: Metadata = { title: "Einladung annehmen", robots: { index: false } };

export default async function EinladungPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <Card className="w-full max-w-md animate-fade-up">
      <CardHeader>
        <CardTitle className="text-2xl">Willkommen bei HandwerkAI</CardTitle>
        <CardDescription>
          Wir haben Ihren Betrieb und Ihren KI-Mitarbeiter für Sie eingerichtet. Legen Sie jetzt Ihr Passwort fest, danach sehen Sie Ihr Dashboard.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <AcceptInviteForm token={token} />
      </CardContent>
    </Card>
  );
}
