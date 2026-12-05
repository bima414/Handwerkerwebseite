import type { Metadata } from "next";
import { CheckCircle2 } from "lucide-react";
import { createServiceClient } from "@/lib/supabase/service";
import { sha256 } from "@/lib/security";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedbackForm } from "./form";

export const metadata: Metadata = { title: "Ihre Bewertung", robots: { index: false, follow: false } };

export default async function PublicFeedbackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = /^[A-Za-z0-9_-]{20,200}$/.test(token);
  const { data } = valid
    ? await createServiceClient()
        .from("feedback")
        .select("submitted_at, expires_at, business:businesses(name, status)")
        .eq("token_hash", sha256(token))
        .maybeSingle()
    : { data: null };
  const business = data?.business as { name: string; status: string } | null;
  const usable = data && !data.submitted_at && new Date(data.expires_at) > new Date() && business?.status === "active";

  return (
    <main className="flex min-h-screen items-start justify-center bg-muted px-4 py-10 sm:py-16">
      <Card className="w-full max-w-lg">
        {usable ? (
          <>
            <CardHeader>
              <CardTitle className="text-xl">Wie zufrieden waren Sie mit {business!.name}?</CardTitle>
              <CardDescription>Ihre ehrliche Meinung hilft dem Betrieb, besser zu werden. Die Angabe ist freiwillig.</CardDescription>
            </CardHeader>
            <CardContent>
              <FeedbackForm token={token} />
            </CardContent>
          </>
        ) : (
          <CardContent className="flex flex-col items-center gap-3 py-6 text-center">
            <CheckCircle2 className="size-10 text-muted-foreground" />
            <p className="font-medium">Dieser Link ist nicht mehr gültig.</p>
            <p className="text-sm text-muted-foreground">Er wurde bereits verwendet oder ist abgelaufen.</p>
          </CardContent>
        )}
      </Card>
    </main>
  );
}
