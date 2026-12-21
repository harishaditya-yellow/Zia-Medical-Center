# Zia booking proxy (Cloudflare Worker)

Lives in the `booking-proxy/` folder of this repo.

Lets the appointment widget tag users as "Booked" in the Yellow.ai CDP.
The Yellow.ai APIs don't allow browsers on other websites to send the
`x-api-key` header, so the widget calls this Worker and the Worker calls Yellow.ai.

## Deploy (about 5 minutes, free Cloudflare account)

```bash
npm install -g wrangler
wrangler login
cd booking-proxy

# Store the two API keys as secrets (paste each key when asked)
wrangler secret put LOOKUP_API_KEY   # key for r4.nexus.yellow.ai
wrangler secret put TAG_API_KEY      # key for r4.cloud.yellow.ai

wrangler deploy
```

`wrangler deploy` prints the Worker URL, e.g.
`https://zia-booking-proxy.<your-subdomain>.workers.dev`.
Put that URL in the widget's `CONFIG.proxyUrl`.

## Allowed websites

Only pages listed in `ALLOWED_ORIGINS` in `worker.js` can call the proxy.
It already includes `https://harishaditya-yellow.github.io`. If you host the
widget somewhere else (for example inside the Yellow.ai app), add that origin
and run `wrangler deploy` again.

## Test it

```bash
curl -X POST 'https://zia-booking-proxy.<your-subdomain>.workers.dev' \
  -H 'Origin: https://harishaditya-yellow.github.io' \
  -H 'Content-Type: application/json' \
  -d '{"phone":"918148012324"}'
```

Success: `{"ok":true,"cdpId":"x1789985305765_..."}`
Failure: `{"ok":false,"step":"User lookup" | "Tag update","error":"...","detail":"..."}`
