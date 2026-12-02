import { CLAUDE_TIMEOUT_MS, getWorkerUrl, isDemo } from './config';

/**
 * Calls Claude through the Cloudflare Worker (which holds the API key and pins
 * the model). Returns parsed JSON from a structured-output response, or throws.
 * Callers always have a precomputed fallback.
 */
export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: 'image/png' | 'image/jpeg'; data: string } };

export interface ClaudeRequest {
  system: string;
  content: ContentBlock[];
  schema: object;
  maxTokens?: number;
  timeoutMs?: number;
}

export class ClaudeUnavailable extends Error {}

export function canCallClaude() {
  return !!getWorkerUrl() && !isDemo() && navigator.onLine !== false;
}

export function imageBlock(dataUrl: string): ContentBlock | null {
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg));base64,(.+)$/);
  if (!m) return null;
  return { type: 'image', source: { type: 'base64', media_type: m[1] as 'image/png', data: m[2] } };
}

export async function callClaudeJson<T>(req: ClaudeRequest): Promise<T> {
  if (!canCallClaude()) throw new ClaudeUnavailable('Claude is not configured, offline, or in demo mode');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), req.timeoutMs ?? CLAUDE_TIMEOUT_MS);
  try {
    const res = await fetch(getWorkerUrl() + '/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        system: req.system,
        max_tokens: req.maxTokens ?? 2500,
        messages: [{ role: 'user', content: req.content }],
        output_config: {
          effort: 'low', // keeps latency inside the demo's 8 s budget
          format: { type: 'json_schema', schema: req.schema },
        },
      }),
    });
    if (!res.ok) throw new Error(`Worker HTTP ${res.status}`);
    const msg = await res.json();
    if (msg.stop_reason === 'refusal') throw new Error('Claude declined the request');
    if (msg.stop_reason === 'max_tokens') throw new Error('Response was cut off');
    const text = (msg.content ?? []).find((b: { type: string }) => b.type === 'text')?.text;
    if (!text) throw new Error('No text in response');
    return JSON.parse(text) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** For #/admin: is the Worker reachable, does it have a key, and does a tiny real call work? */
export async function checkClaude(): Promise<string> {
  const url = getWorkerUrl();
  if (!url) return 'No Worker URL set.';
  try {
    const h = await (await fetch(url + '/health', { signal: AbortSignal.timeout(8000) })).json();
    if (!h.hasKey) return 'Worker reachable, but ANTHROPIC_API_KEY is not set in Cloudflare.';
    const t0 = performance.now();
    const r = await callClaudeJson<{ ok: boolean }>({
      system: 'Reply with {"ok": true}.',
      content: [{ type: 'text', text: 'ping' }],
      schema: { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } },
      maxTokens: 50,
      timeoutMs: 15000,
    });
    return r.ok ? `Claude connected (${h.model}, ${Math.round(performance.now() - t0)} ms).` : 'Unexpected reply.';
  } catch (e) {
    return `Problem: ${String(e)}`;
  }
}
