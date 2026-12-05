"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * React 19 setzt <form action={…}> nach jeder Server Action zurück. Bei Validierungsfehlern
 * gingen dadurch alle Eingaben verloren. Dieser Hook merkt sich die abgeschickten Werte und
 * stellt sie wieder her, wenn die Aktion nicht erfolgreich war (state.ok !== true).
 */
export function useKeepFormValues(state: { ok?: boolean }, externalRef?: React.RefObject<HTMLFormElement | null>) {
  const ownRef = useRef<HTMLFormElement>(null);
  const ref = externalRef ?? ownRef;
  const submitted = useRef<FormData | null>(null);

  useLayoutEffect(() => {
    const form = ref.current;
    if (!form) return;
    if (state.ok) {
      submitted.current = null;
      return;
    }
    const values = submitted.current;
    if (!values) return;
    for (const el of Array.from(form.elements)) {
      if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) continue;
      if (!el.name || el.type === "hidden" || el.type === "file") continue;
      if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
        el.checked = values.getAll(el.name).includes(el.value);
      } else {
        const v = values.get(el.name);
        if (typeof v === "string") el.value = v;
      }
    }
  }, [state, ref]);

  return {
    ref,
    onSubmit: (e: React.FormEvent<HTMLFormElement>) => {
      submitted.current = new FormData(e.currentTarget);
    },
  };
}
