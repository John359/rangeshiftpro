// Set ALLOWED_ORIGIN in Deno Deploy to your site's origin, e.g. https://name.github.io
const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") ?? "*";
const ALLOWED_ENDPOINTS = new Set(["/api/v3/account"]); // read-only
const cors = { "Access-Control-Allow-Origin": ALLOWED_ORIGIN, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
async function hmacSHA256(secret: string, data: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method === "GET" && url.pathname === "/ping") return json({ ok: true, proxy: "RangeShift proxy", version: "1.1" });
  if (req.method !== "POST" || url.pathname !== "/binance") return json({ error: "Not found" }, 404);
  const origin = req.headers.get("Origin");
  if (ALLOWED_ORIGIN !== "*" && origin !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed" }, 403);
  let body;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }
  const { endpoint, apiKey, apiSecret } = body ?? {};
  if (!endpoint || !apiKey || !apiSecret) return json({ error: "Missing endpoint, apiKey or apiSecret" }, 400);
  if (!ALLOWED_ENDPOINTS.has(endpoint)) return json({ error: "Endpoint not allowed" }, 403);
  const query = `timestamp=${Date.now()}`;
  const signature = await hmacSHA256(String(apiSecret), query);
  try {
    const res = await fetch(`https://api.binance.com${endpoint}?${query}&signature=${signature}`, {
      headers: { "X-MBX-APIKEY": String(apiKey) }, signal: AbortSignal.timeout(12000),
    });
    return json(await res.json().catch(() => ({})), res.status);
  } catch {
    return json({ error: "Binance request failed" }, 502);
  }
});
