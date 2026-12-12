// Nachbildung der Scaleway-TEM-API für E2E-Tests. Speichert eingehende Mails im Speicher.
//   POST /transactional-email/v1alpha1/regions/:region/emails  -> wie Scaleway
//   GET  /__sent   -> alle bisher empfangenen Mails (JSON)
import { createServer } from "node:http";

const port = Number(process.argv[2] ?? 3199);
const sent = [];

createServer((req, res) => {
  if (req.method === "GET" && req.url === "/__sent") {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify(sent));
  }
  if (req.method === "GET") return res.end("ok");
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    if (req.headers["x-auth-token"] !== "e2e-scw-secret") {
      res.statusCode = 401;
      return res.end("{}");
    }
    const body = JSON.parse(raw || "{}");
    sent.push({ url: req.url, ...body });
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ emails: [{ id: `e2e-${sent.length}`, status: "new" }] }));
  });
}).listen(port, "127.0.0.1");
