"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, RefreshCw, Send, Sparkles } from "lucide-react";
import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MAIL_PRESETS } from "@/lib/mailbox/presets";
import type { FormState } from "@/lib/validation/common";
import { connectMailbox, newMailDraft, rejectMailDraft, sendMailReply, syncNow, type SyncState } from "./actions";

/** Abruf-Knopf. Mit `auto` wird beim Öffnen einmal abgerufen, wenn der letzte Abruf älter als 5 Minuten ist. */
export function SyncButton({ auto }: { auto: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [state, setState] = useState<SyncState>({});
  const ran = useRef(false);
  const run = () =>
    start(async () => {
      const r = await syncNow();
      setState(r);
      router.refresh();
    });
  useEffect(() => {
    if (auto && !ran.current) {
      ran.current = true;
      run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);
  return (
    <div className="flex items-center gap-2">
      {state.error && <span className="text-xs text-destructive">{state.error}</span>}
      {state.ok && !pending && <span className="text-xs text-muted-foreground">{state.fetched ? `${state.fetched} neue Mails` : "Keine neuen Mails"}</span>}
      <Button variant="outline" size="sm" onClick={run} disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />} {pending ? "Wird abgerufen …" : "Jetzt abrufen"}
      </Button>
    </div>
  );
}

function FieldError({ state, name }: { state: FormState; name: string }) {
  const msg = state.fieldErrors?.[name];
  return msg ? <p className="text-xs text-destructive">{msg}</p> : null;
}

export function ConnectForm() {
  const [state, action] = useActionState<FormState, FormData>(connectMailbox, {});
  const keep = useKeepFormValues(state);
  const [preset, setPreset] = useState(MAIL_PRESETS[0].id);
  const custom = preset === "andere";
  const hint = MAIL_PRESETS.find((p) => p.id === preset)?.hint;
  return (
    <form {...keep} action={action} className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="preset">Ihr E-Mail-Anbieter</Label>
        <NativeSelect id="preset" name="preset" value={preset} onChange={(e) => setPreset(e.target.value)}>
          {MAIL_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
          <option value="andere">Anderer Anbieter (Server selbst eintragen)</option>
        </NativeSelect>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="email">E-Mail-Adresse</Label>
          <Input id="email" name="email" type="email" autoComplete="off" required placeholder="info@ihr-betrieb.de" />
          <FieldError state={state} name="email" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="password">Passwort bzw. App-Passwort</Label>
          <Input id="password" name="password" type="password" autoComplete="new-password" required />
          <FieldError state={state} name="password" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="display_name">Absendername (optional)</Label>
          <Input id="display_name" name="display_name" maxLength={120} placeholder="Elektro Muster GmbH" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="username">Benutzername (nur wenn abweichend)</Label>
          <Input id="username" name="username" autoComplete="off" placeholder="meist die E-Mail-Adresse" />
        </div>
      </div>
      {custom && (
        <div className="grid gap-4 rounded-lg border p-4 sm:grid-cols-[1fr_120px]">
          <div className="grid gap-1.5">
            <Label htmlFor="imap_host">Posteingangsserver (IMAP)</Label>
            <Input id="imap_host" name="imap_host" placeholder="imap.ihr-anbieter.de" />
            <FieldError state={state} name="imap_host" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="imap_port">Port</Label>
            <NativeSelect id="imap_port" name="imap_port" defaultValue="993">
              <option value="993">993 (SSL)</option>
              <option value="143">143 (STARTTLS)</option>
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="smtp_host">Postausgangsserver (SMTP)</Label>
            <Input id="smtp_host" name="smtp_host" placeholder="smtp.ihr-anbieter.de" />
            <FieldError state={state} name="smtp_host" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="smtp_port">Port</Label>
            <NativeSelect id="smtp_port" name="smtp_port" defaultValue="465">
              <option value="465">465 (SSL)</option>
              <option value="587">587 (STARTTLS)</option>
            </NativeSelect>
          </div>
        </div>
      )}
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      <div>
        <SubmitButton pendingText="Verbindung wird geprüft …">Postfach verbinden</SubmitButton>
      </div>
    </form>
  );
}

/**
 * Antwortbereich: zeigt den KI-Entwurf zum Prüfen. Der Betrieb kann ihn unverändert freigeben, anpassen
 * oder ablehnen und selbst schreiben. Gesendet wird nur per Klick.
 */
export function ReplyPanel({
  id, draft, draftSource, to, canDraft,
}: {
  id: string;
  draft: string | null;
  draftSource: "ki" | null;
  to: string;
  canDraft: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(sendMailReply, {});
  const [draftState, draftAction] = useActionState<FormState, FormData>(newMailDraft, {});
  const [text, setText] = useState(draft ?? "");
  const fillIn = /\[bitte ergänzen[^\]]*\]/i.test(text);

  if (state.ok) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-success-soft px-4 py-3 text-sm text-success">
        <CheckCircle2 className="size-4" /> Antwort an {to} gesendet.
      </p>
    );
  }
  return (
    <div className="grid gap-3">
      {draftSource === "ki" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Sparkles className="size-4 text-highlight" /> Entwurf der KI. Bitte lesen und bei Bedarf anpassen. Gesendet wird erst nach Ihrer Freigabe.
        </p>
      )}
      <form action={action} className="grid gap-2">
        <input type="hidden" name="id" value={id} />
        <Textarea
          name="body"
          rows={12}
          maxLength={20000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ihre Antwort …"
          aria-label="Antwort"
        />
        {fillIn && <p className="text-sm text-warning">Im Entwurf steht noch [bitte ergänzen ...]. Bitte ausfüllen, sonst kann nicht gesendet werden.</p>}
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <SubmitButton pendingText="Wird gesendet …" disabled={!text.trim() || fillIn}>
            <Send /> {draftSource === "ki" && text.trim() === (draft ?? "").trim() ? "Entwurf freigeben und senden" : "Senden"}
          </SubmitButton>
          <span className="text-xs text-muted-foreground">an {to}, über Ihr eigenes Postfach</span>
        </div>
      </form>
      <div className="flex flex-wrap gap-2 border-t pt-3">
        {draftSource === "ki" && (
          <form action={rejectMailDraft} onSubmit={() => setText("")}>
            <input type="hidden" name="id" value={id} />
            <Button type="submit" variant="outline" size="sm">Entwurf ablehnen und selbst schreiben</Button>
          </form>
        )}
        {canDraft && (
          <form action={draftAction}>
            <input type="hidden" name="id" value={id} />
            <SubmitButton variant="ghost" size="sm" pendingText="KI schreibt …">
              <Sparkles /> {draft ? "Neuen Entwurf erstellen" : "Entwurf von der KI erstellen"}
            </SubmitButton>
          </form>
        )}
        {draftState.error && <p className="w-full text-sm text-destructive">{draftState.error}</p>}
      </div>
    </div>
  );
}
