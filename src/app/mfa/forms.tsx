"use client";

import { useActionState, useState, useTransition } from "react";
import { Field } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  confirmEnrollment,
  redeemRecoveryCode,
  regenerateRecoveryCodes,
  startEnrollment,
  verifyChallenge,
  type EnrollState,
  type MfaState,
} from "./actions";

function ErrorMessage({ error }: { error?: string }) {
  return error ? <Alert variant="destructive">{error}</Alert> : null;
}

export function RecoveryCodeList({ codes, next }: { codes: string[]; next: string }) {
  return (
    <div className="grid gap-4">
      <Alert variant="warning">
        Speichern Sie diese Wiederherstellungscodes jetzt an einem sicheren Ort. Jeder Code funktioniert genau einmal,
        falls Sie keinen Zugriff auf Ihre Authenticator-App haben. Sie werden nicht noch einmal angezeigt.
      </Alert>
      <ul aria-label="Wiederherstellungscodes" className="grid grid-cols-2 gap-2 rounded-lg border bg-muted p-4 font-mono text-sm">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <Button asChild>
        <a href={next}>Codes gespeichert, weiter</a>
      </Button>
    </div>
  );
}

/**
 * Bleibt über alle Zustände an derselben Stelle gemountet: Nach der Bestätigung setzt Supabase neue Cookies (aal2),
 * Next.js rendert die Seite neu, und die einmalig angezeigten Codes dürfen dabei nicht verloren gehen.
 */
export function MfaPanel({ mode, factorId, next }: { mode: "enroll" | "challenge" | "active"; factorId?: string; next: string }) {
  const [started, setStarted] = useState<EnrollState>({});
  const [pending, startTransition] = useTransition();
  const [state, action] = useActionState<EnrollState, FormData>(confirmEnrollment, {});
  const [regenerated, setRegenerated] = useState<MfaState>({});

  const codes = state.codes ?? regenerated.codes;
  if (codes) return <RecoveryCodeList codes={codes} next={next} />;

  if (mode === "challenge" && factorId) {
    return (
      <div className="grid gap-8">
        <ChallengeForm factorId={factorId} next={next} />
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Kein Zugriff auf die App? Wiederherstellungscode verwenden</summary>
          <div className="mt-4">
            <RecoveryForm next={next} />
          </div>
        </details>
      </div>
    );
  }

  if (mode === "active") {
    return (
      <div className="grid gap-4">
        <a href={next} className="text-sm font-medium underline">
          Weiter
        </a>
        <ErrorMessage error={regenerated.error} />
        <Button variant="outline" disabled={pending} onClick={() => startTransition(async () => setRegenerated(await regenerateRecoveryCodes()))}>
          {pending ? "Wird erzeugt …" : "Neue Wiederherstellungscodes erzeugen"}
        </Button>
      </div>
    );
  }

  if (!started.factorId) {
    return (
      <div className="grid gap-4">
        <ErrorMessage error={started.error} />
        <Button disabled={pending} onClick={() => startTransition(async () => setStarted(await startEnrollment()))}>
          {pending ? "Wird vorbereitet …" : "Einrichtung starten"}
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-4">
      <ErrorMessage error={state.error} />
      <p className="text-sm text-muted-foreground">
        Scannen Sie den QR-Code mit einer Authenticator-App (z. B. Google Authenticator, Microsoft Authenticator,
        1Password) und geben Sie den angezeigten Code ein.
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element -- QR-Code kommt als data:-URL von Supabase */}
      <img src={started.qrCode} alt="QR-Code für die Authenticator-App" className="size-48 self-center rounded border bg-white p-2" />
      <p className="text-xs text-muted-foreground">
        Manuelle Eingabe: <code data-testid="totp-secret" className="break-all font-mono">{started.secret}</code>
      </p>
      <input type="hidden" name="factorId" value={started.factorId} />
      <Field label="Code aus der App" htmlFor="code">
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required />
      </Field>
      <SubmitButton pendingText="Wird geprüft …">Faktor bestätigen</SubmitButton>
    </form>
  );
}

function ChallengeForm({ factorId, next }: { factorId: string; next: string }) {
  const [state, action] = useActionState<MfaState, FormData>(verifyChallenge, {});
  return (
    <form action={action} className="grid gap-4">
      <ErrorMessage error={state.error} />
      <input type="hidden" name="factorId" value={factorId} />
      <input type="hidden" name="next" value={next} />
      <Field label="Code aus der App" htmlFor="code">
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus />
      </Field>
      <SubmitButton pendingText="Wird geprüft …">Bestätigen</SubmitButton>
    </form>
  );
}

function RecoveryForm({ next }: { next: string }) {
  const [state, action] = useActionState<MfaState, FormData>(redeemRecoveryCode, {});
  return (
    <form action={action} className="grid gap-4">
      <ErrorMessage error={state.error} />
      <input type="hidden" name="next" value={next} />
      <Field label="Wiederherstellungscode" htmlFor="recoveryCode" hint="Danach richten Sie sofort einen neuen zweiten Faktor ein.">
        <Input id="recoveryCode" name="recoveryCode" autoComplete="off" placeholder="XXXXX-XXXXX" required />
      </Field>
      <SubmitButton variant="outline" pendingText="Wird geprüft …">Code einlösen</SubmitButton>
    </form>
  );
}
