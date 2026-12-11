/** Statische Beispielunterhaltung zur Veranschaulichung – deutlich als Beispiel gekennzeichnet. */
export function ChatPreview() {
  const msgs: { from: "kunde" | "ki"; text: string }[] = [
    { from: "kunde", text: "Hallo, bei uns fliegt ständig die Sicherung raus, sobald der Wasserkocher läuft. Können Sie vorbeikommen?" },
    { from: "ki", text: "Das klingt nach einer Überlastung des Stromkreises oder einem defekten Gerät. Wir prüfen das gern vor Ort. Riecht es verbrannt oder ist etwas heiß geworden? Dann bitte den Stromkreis abgeschaltet lassen." },
    { from: "kunde", text: "Nein, nichts Auffälliges. Was kostet das ungefähr?" },
    { from: "ki", text: "Einen verbindlichen Preis kann ich Ihnen hier nicht nennen, er hängt vom Befund ab. Gern nehme ich einen Terminwunsch für die Fehlersuche auf. Unten sehen Sie freie Zeiten, unser Team bestätigt den Termin." },
  ];
  return (
    <div className="relative mx-auto w-full max-w-md rounded-2xl border border-white/10 bg-white p-4 text-left text-sm text-foreground shadow-2xl">
      <div className="mb-3 flex items-center justify-between border-b pb-3">
        <div>
          <p className="font-semibold">Lisa · Elektro Muster</p>
          <p className="text-xs text-muted-foreground">Digitale Assistentin</p>
        </div>
        <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">Beispiel</span>
      </div>
      <div className="space-y-2.5">
        {msgs.map((m, i) => (
          <div key={i} className={m.from === "kunde" ? "flex justify-end" : "flex"}>
            <p className={m.from === "kunde" ? "max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-primary-foreground" : "max-w-[85%] rounded-2xl rounded-bl-sm bg-muted px-3 py-2"}>
              {m.text}
            </p>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <span className="rounded-lg border px-3 py-1.5 text-xs">Di, 10:00</span>
        <span className="rounded-lg border px-3 py-1.5 text-xs">Di, 14:00</span>
        <span className="rounded-lg border px-3 py-1.5 text-xs">Mi, 08:00</span>
      </div>
    </div>
  );
}
