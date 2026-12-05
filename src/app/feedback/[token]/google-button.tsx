import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { openGoogleReview } from "./actions";

/** Gleicher Hinweis für alle Kunden, egal wie sie intern bewertet haben. */
export function GoogleReviewButton({ token, intro }: { token: string; intro: string }) {
  return (
    <form action={openGoogleReview} className="grid gap-2 rounded-xl border bg-muted/50 p-4 text-sm" data-testid="google-review">
      <input type="hidden" name="token" value={token} />
      <p>{intro}</p>
      <Button type="submit" variant="outline" className="justify-self-start">
        <ExternalLink /> Auf Google bewerten
      </Button>
      <p className="text-xs text-muted-foreground">Sie verlassen diese Seite. Für Google gelten deren Datenschutzbestimmungen.</p>
    </form>
  );
}
