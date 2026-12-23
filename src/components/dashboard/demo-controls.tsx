import { RefreshCw, Presentation } from "lucide-react";
import { SubmitButton } from "@/components/forms/submit-button";
import { resetDemoData, setDemoMode } from "@/app/dashboard/vorfuehrung/actions";

/** Schalter unten im Menü, nur im Musterbetrieb sichtbar. */
export function DemoControls({ on }: { on: boolean }) {
  return (
    <div className="mt-auto grid gap-2 border-t border-white/10 px-3 pt-4 text-xs text-white/60" data-testid="demo-controls">
      <form action={setDemoMode}>
        <input type="hidden" name="on" value={on ? "false" : "true"} />
        <SubmitButton size="sm" variant="ghost" pendingText="Moment …" className="w-full justify-start px-0 text-white/70 hover:bg-white/5 hover:text-white">
          <Presentation /> {on ? "Vorführmodus beenden" : "Vorführmodus starten"}
        </SubmitButton>
      </form>
      {!on && (
        <form action={resetDemoData}>
          <SubmitButton size="sm" variant="ghost" pendingText="Wird erneuert …" className="w-full justify-start px-0 text-white/70 hover:bg-white/5 hover:text-white">
            <RefreshCw /> Beispieldaten auffrischen
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
