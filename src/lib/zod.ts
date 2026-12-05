import { z } from "zod";

// Zod 4 prüft beim ersten Parsen mit `new Function("")`, ob eval erlaubt ist. Das verstößt gegen die CSP
// (kein 'unsafe-eval'). jitless schaltet die Prüfung und den JIT-Pfad ab; Validierung bleibt identisch.
z.config({ jitless: true });

export { z };
