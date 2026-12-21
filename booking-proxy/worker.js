/**
 * Zia Medical Center — booking proxy (Cloudflare Worker)
 *
 * The browser widget can't call the Yellow.ai CDP APIs directly: their CORS
 * rules block the x-api-key header from other websites. This Worker makes the
 * two calls server-side and keeps both API keys out of the page.
 *
 *   POST /   body: {"phone":"918148012324"}
 *   1) GET  r4.nexus.yellow.ai/cdp/api/v1/user/{phone}?bot=...   -> data.id.value
 *   2) PUT  r4.cloud.yellow.ai/cdp/api/v1/user/{id}?bot=...      {"tags":["Booked"]}
 *
 * Responses:
 *   200 {"ok":true,"cdpId":"x1789985305765_..."}
 *   4xx/5xx {"ok":false,"step":"User lookup"|"Tag update","error":"...","detail":"..."}
 *
 * Secrets (set with wrangler, never commit them):
 *   LOOKUP_API_KEY  key for r4.nexus.yellow.ai
 *   TAG_API_KEY     key for r4.cloud.yellow.ai
 */

const BOT_ID = "x1789985305765";
const TAGS = ["Booked"];
const LOOKUP_BASE = "https://r4.nexus.yellow.ai";
const TAG_BASE = "https://r4.cloud.yellow.ai";

// Websites allowed to call this proxy. Add your Yellow.ai app's origin here too if it differs.
const ALLOWED_ORIGINS = [
  "https://harishaditya-yellow.github.io",
];

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = ALLOWED_ORIGINS.includes(origin);
    const cors = {
      "Access-Control-Allow-Origin": allowed ? origin : ALLOWED_ORIGINS[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    };
    const json = (body, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, "Content-Type": "application/json" },
      });

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);
    if (!allowed) return json({ ok: false, error: "Origin not allowed" }, 403);
    if (!env.LOOKUP_API_KEY || !env.TAG_API_KEY) {
      return json({ ok: false, error: "Proxy is missing its API key secrets" }, 500);
    }

    let phone;
    try {
      ({ phone } = await request.json());
    } catch {
      return json({ ok: false, error: "Body must be JSON: {\"phone\":\"...\"}" }, 400);
    }
    phone = String(phone || "").replace(/\D/g, "").replace(/^00/, "");
    if (!/^\d{9,15}$/.test(phone)) return json({ ok: false, error: "Invalid phone number" }, 400);

    // Step 1 — look up the CDP user by phone
    let cdpId;
    try {
      const res = await fetch(
        `${LOOKUP_BASE}/cdp/api/v1/user/${encodeURIComponent(phone)}?bot=${BOT_ID}`,
        { headers: { Accept: "application/json", "x-api-key": env.LOOKUP_API_KEY } }
      );
      const text = await res.text();
      if (!res.ok) {
        return json({ ok: false, step: "User lookup", error: `HTTP ${res.status}`, detail: text.slice(0, 200) }, res.status === 404 ? 404 : 502);
      }
      try { cdpId = JSON.parse(text)?.data?.id?.value; } catch {}
      if (!cdpId) return json({ ok: false, step: "User lookup", error: `No user found for ${phone}` }, 404);
    } catch (err) {
      return json({ ok: false, step: "User lookup", error: String(err && err.message || err) }, 502);
    }

    // Step 2 — tag that user as Booked
    try {
      const res = await fetch(
        `${TAG_BASE}/cdp/api/v1/user/${encodeURIComponent(cdpId)}?bot=${BOT_ID}`,
        {
          method: "PUT",
          headers: { "x-api-key": env.TAG_API_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({ tags: TAGS }),
        }
      );
      const text = await res.text();
      if (!res.ok) {
        return json({ ok: false, step: "Tag update", error: `HTTP ${res.status}`, detail: text.slice(0, 200), cdpId }, 502);
      }
    } catch (err) {
      return json({ ok: false, step: "Tag update", error: String(err && err.message || err), cdpId }, 502);
    }

    return json({ ok: true, cdpId });
  },
};
