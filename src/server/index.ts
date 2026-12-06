import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
const ROOT = process.cwd(), PORT = Number(process.env.PORT ?? 8787);
const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json" };
/** Static allowlist only: no arbitrary file reads. */
const ROUTES: Record<string, string> = {
  "/": "web/index.html", "/app.js": "web/app.js", "/styles.css": "web/styles.css",
  "/api/v1/backtest": "data/backtest.json",
  "/vendor/lightweight-charts.js": "node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.js",
};
createServer(async (req, res) => {
  const path = new URL(req.url ?? "/", "http://x").pathname; const f = ROUTES[path];
  if (!f || normalize(f).startsWith("..")) { res.writeHead(404).end("not found"); return; }
  try { const b = await readFile(join(ROOT, f)); res.writeHead(200, { "content-type": MIME[extname(f)] ?? "text/plain", "cache-control": "no-store" }).end(b); }
  catch { res.writeHead(503, { "content-type": "application/json" }).end(JSON.stringify({ error: "unavailable", hint: "run: node scripts/run-backtest.ts" })); }
}).listen(PORT, () => console.log(`AXON research viewer http://localhost:${PORT} (paper/research only; live execution disabled)`));
