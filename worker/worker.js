/**
 * Invisible Thread — Claude proxy (Cloudflare Worker).
 *
 * Paste this whole file into the Cloudflare dashboard editor (Workers → your
 * worker → Edit code), or deploy it with wrangler. The only setting you must
 * add is the secret ANTHROPIC_API_KEY (Settings → Variables and Secrets → Secret).
 *
 * The browser never sees the key. Guardrails, since the endpoint is public:
 *  - only requests from ALLOWED_ORIGINS (your GitHub Pages site) are served
 *  - the model is fixed here; the website cannot pick a more expensive one
 *  - max_tokens and request size are capped; only known fields are forwarded
 */

const DEFAULT_ALLOWED_ORIGINS = 'https://mayacole1-glitch.github.io,http://localhost:5173';
const DEFAULT_MODEL = 'claude-sonnet-5-5';
const MAX_TOKENS_CAP = 4000;
const MAX_BODY_BYTES = 3_000_000;
const FORWARDED_FIELDS = ['system', 'messages', 'max_tokens', 'output_config'];

function allowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || DEFAULT_ALLOWED_ORIGINS).split(',').map((s) => s.trim());
}

function corsHeaders(origin, env) {
  const allowed = allowedOrigins(env);
  return {
    'Access-Control-Allow-Origin': origin && allowed.includes(origin) ? origin : allowed[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'content-type': 'application/json' } });
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin');
    const cors = corsHeaders(origin, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const url = new URL(req.url);
    if (url.pathname === '/health' || url.pathname === '/') {
      return json({ ok: true, hasKey: !!env.ANTHROPIC_API_KEY, model: env.MODEL || DEFAULT_MODEL }, 200, cors);
    }
    if (url.pathname !== '/v1/messages' || req.method !== 'POST') return json({ error: 'not_found' }, 404, cors);
    if (!origin || !allowedOrigins(env).includes(origin)) return json({ error: 'forbidden_origin' }, 403, cors);
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'missing_api_key' }, 500, cors);

    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: 'body_too_large' }, 413, cors);
    let incoming;
    try {
      incoming = JSON.parse(raw);
    } catch {
      return json({ error: 'invalid_json' }, 400, cors);
    }

    const body = { model: env.MODEL || DEFAULT_MODEL };
    for (const k of FORWARDED_FIELDS) if (k in incoming) body[k] = incoming[k];
    body.max_tokens = Math.min(Number(body.max_tokens) || 2000, MAX_TOKENS_CAP);
    // If a safety classifier declines, let the API retry on a fallback model.
    body.fallbacks = 'default';

    const upstream = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'server-side-fallback-2026-07-01',
      },
      body: JSON.stringify(body),
    });
    return new Response(upstream.body, { status: upstream.status, headers: { ...cors, 'content-type': 'application/json' } });
  },
};
