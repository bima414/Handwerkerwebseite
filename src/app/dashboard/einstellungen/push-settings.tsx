"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, BellOff, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deletePushSubscription, savePushSubscription, sendTestPush } from "./push-actions";

type Status = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";
const SW_URL = "/sw.js";
const SW_SCOPE = "/dashboard/";

function urlBase64ToUint8Array(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? "Android" : isIos() ? "iPhone/iPad" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Gerät";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${os}, ${browser}`;
}

export function PushSettings({ publicKey, devices }: { publicKey: string | null; devices: number }) {
  const [status, setStatus] = useState<Status>("loading");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      let next: Status;
      if (!supported) next = isIos() && !isStandalone() ? "ios-install" : "unsupported";
      else if (Notification.permission === "denied") next = "denied";
      else {
        const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
        const sub = await reg?.pushManager.getSubscription();
        next = sub ? "on" : "off";
      }
      if (!cancelled) setStatus(next);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const enable = () =>
    startTransition(async () => {
      setMessage(null);
      if (!publicKey) return;
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        return;
      }
      try {
        const reg = await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
        await navigator.serviceWorker.ready;
        const sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
        const json = sub.toJSON();
        const result = await savePushSubscription({ endpoint: json.endpoint, keys: json.keys, device_label: deviceLabel() });
        if (!result.ok) await sub.unsubscribe();
        setStatus(result.ok ? "on" : "off");
        setMessage({ ok: result.ok, text: result.message });
      } catch {
        setMessage({ ok: false, text: "Die Anmeldung für Push-Benachrichtigungen ist fehlgeschlagen." });
      }
    });

  const disable = () =>
    startTransition(async () => {
      setMessage(null);
      const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        const result = await deletePushSubscription(sub.endpoint);
        await sub.unsubscribe();
        setMessage({ ok: result.ok, text: result.message });
      }
      setStatus("off");
    });

  const test = () =>
    startTransition(async () => {
      const result = await sendTestPush();
      setMessage({ ok: result.ok, text: result.message });
    });

  if (!publicKey) {
    return <p className="text-sm text-muted-foreground">Push-Benachrichtigungen sind auf der Plattform noch nicht eingerichtet.</p>;
  }

  return (
    <div className="grid gap-3 text-sm" data-testid="push-settings" data-status={status}>
      {status === "ios-install" && (
        <p>
          Auf iPhone und iPad funktionieren Mitteilungen nur, wenn HandwerkAI auf dem Home-Bildschirm liegt: In Safari auf Teilen tippen, dann
          „Zum Home-Bildschirm“. Danach HandwerkAI über das neue Symbol öffnen und hier einschalten.
        </p>
      )}
      {status === "unsupported" && <p className="text-muted-foreground">Dieser Browser unterstützt keine Push-Benachrichtigungen.</p>}
      {status === "denied" && (
        <p className="text-muted-foreground">
          Mitteilungen sind für diese Seite im Browser blockiert. Erlauben Sie sie in den Website-Einstellungen des Browsers und laden Sie die
          Seite neu.
        </p>
      )}
      {status === "off" && (
        <>
          <p>Sie bekommen eine Mitteilung bei neuen Anfragen, Rückrufwünschen, Terminanfragen und wenn ein Kunde im Chat mit Ihnen sprechen möchte. Die Mitteilung enthält keine Kundendaten.</p>
          <Button type="button" onClick={enable} disabled={pending} className="justify-self-start">
            <Bell /> Auf diesem Gerät einschalten
          </Button>
        </>
      )}
      {status === "on" && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={test} disabled={pending}>
            <Send /> Testnachricht senden
          </Button>
          <Button type="button" variant="ghost" onClick={disable} disabled={pending}>
            <BellOff /> Auf diesem Gerät ausschalten
          </Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {devices === 0 ? "Für Ihr Konto ist noch kein Gerät angemeldet." : devices === 1 ? "Für Ihr Konto ist 1 Gerät angemeldet." : `Für Ihr Konto sind ${devices} Geräte angemeldet.`}
      </p>
      {message && (
        <p role="status" className={message.ok ? "text-emerald-700" : "text-destructive"}>
          {message.text}
        </p>
      )}
    </div>
  );
}
