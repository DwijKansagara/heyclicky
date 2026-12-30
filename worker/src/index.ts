/**
 * HeyClicky Cloudflare Worker Proxy (Google Gemini + Smart Edge Caching)
 *
 * Mirrors farzaa/clicky's worker/src/index.ts proxy architecture so desktop
 * binaries never embed raw API keys when deployed via a Worker.
 *
 * Routes:
 *   GET  /health  -> Health check
 *   GET  /models  -> Active Gemini free-tier catalog (Edge Cache + SWR)
 *   GET  /voices  -> Paginated free Edge Neural TTS presets (Edge Cache + SWR)
 *   POST /chat    -> Google Gemini streamGenerateContent (SSE) / generateContent
 *   POST /tts     -> Optional Gemini TTS proxy (desktop uses free Edge Neural TTS natively)
 */

export interface Env {
  GEMINI_API_KEY: string;
  DEFAULT_GEMINI_MODEL?: string;
  GEMINI_TTS_MODEL?: string;
  ALLOWED_ORIGINS?: string;
}

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const ALLOWED_MODELS = new Set([
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-3-flash-preview',
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-2.5-flash-preview-tts',
]);

const CURATED_VOICES = [
  { id: 'en-US-AvaMultilingualNeural', name: 'Ava', tone: 'Warm, natural & bright (default)', lang: 'en-US' },
  { id: 'en-US-AndrewMultilingualNeural', name: 'Andrew', tone: 'Friendly, confident & relaxed', lang: 'en-US' },
  { id: 'en-US-EmmaMultilingualNeural', name: 'Emma', tone: 'Cheerful, clear & expressive', lang: 'en-US' },
  { id: 'en-US-BrianMultilingualNeural', name: 'Brian', tone: 'Calm, conversational & crisp', lang: 'en-US' },
  { id: 'en-US-AriaNeural', name: 'Aria', tone: 'Energetic & engaging teacher', lang: 'en-US' },
  { id: 'en-US-GuyNeural', name: 'Guy', tone: 'Steady, upbeat & grounded', lang: 'en-US' },
  { id: 'en-GB-SoniaNeural', name: 'Sonia', tone: 'Refined, friendly British', lang: 'en-GB' },
  { id: 'en-IN-NeerjaExpressiveNeural', name: 'Neerja', tone: 'Expressive Indian English', lang: 'en-IN' },
];

const DEFAULT_PAGE_LIMIT = 10;
const MAX_PAGE_LIMIT = 25;

function getCorsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') || '*';
  const allowList = env.ALLOWED_ORIGINS
    ? env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
    : [];
  const allowOrigin =
    allowList.length === 0 || allowList.includes('*') || allowList.includes(origin)
      ? origin
      : allowList[0];

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Version',
    'Vary': 'Origin',
  };
}

function jsonResponse(
  data: unknown,
  status: number,
  cors: Record<string, string>,
  cacheControl = 'no-store'
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...cors,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function cachedJsonFetch(
  request: Request,
  ctx: ExecutionContext,
  cacheTtlSeconds: number,
  compute: () => Promise<{ body: unknown; status: number }>
): Promise<{ body: unknown; status: number; hit: boolean }> {
  const cache = (caches as unknown as { default?: Cache }).default;
  const cacheKey = new Request(request.url, { method: 'GET' });

  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      return { body: await cached.json(), status: cached.status, hit: true };
    }
  }

  const result = await compute();
  if (cache && result.status === 200) {
    const toStore = new Response(JSON.stringify(result.body), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': `public, max-age=${cacheTtlSeconds}, stale-while-revalidate=3600`,
      },
    });
    ctx.waitUntil(cache.put(cacheKey, toStore));
  }
  return { ...result, hit: false };
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const cors = getCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    try {
      if (url.pathname === '/health' && request.method === 'GET') {
        return jsonResponse(
          {
            ok: true,
            service: 'heyclicky-gemini-proxy',
            defaultModel: env.DEFAULT_GEMINI_MODEL || DEFAULT_MODEL,
            hasGeminiKey: Boolean(env.GEMINI_API_KEY),
          },
          200,
          cors,
          'public, max-age=60'
        );
      }

      if (url.pathname === '/voices' && request.method === 'GET') {
        const result = await cachedJsonFetch(request, ctx, 3600, async () => {
          const q = (url.searchParams.get('q') || '').trim().toLowerCase();
          const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
          const rawLimit = parseInt(url.searchParams.get('limit') || String(DEFAULT_PAGE_LIMIT), 10) || DEFAULT_PAGE_LIMIT;
          const limit = Math.min(MAX_PAGE_LIMIT, Math.max(1, rawLimit));

          const filtered = q
            ? CURATED_VOICES.filter(
                (v) =>
                  v.name.toLowerCase().includes(q) ||
                  v.tone.toLowerCase().includes(q) ||
                  v.id.toLowerCase().includes(q)
              )
            : CURATED_VOICES;

          const start = (page - 1) * limit;
          const items = filtered.slice(start, start + limit);
          const nextCursor = start + limit < filtered.length ? String(page + 1) : null;

          return {
            status: 200,
            body: { items, total: filtered.length, page, limit, nextCursor },
          };
        });

        return jsonResponse(
          result.body,
          result.status,
          { ...cors, 'X-Cache': result.hit ? 'HIT' : 'MISS' },
          'public, max-age=3600, stale-while-revalidate=86400'
        );
      }

      if (url.pathname === '/models' && request.method === 'GET') {
        if (!env.GEMINI_API_KEY) {
          return jsonResponse(
            {
              models: [
                { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Free Tier Default)', tier: 'free' },
                { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Fast Multimodal)', tier: 'free' },
                { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Lightweight)', tier: 'free' },
                { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite', tier: 'free' },
              ],
              source: 'fallback-catalog',
            },
            200,
            cors,
            'public, max-age=300, stale-while-revalidate=3600'
          );
        }

        const result = await cachedJsonFetch(request, ctx, 300, async () => {
          const upstream = await fetch(`${GEMINI_API_BASE}/models?pageSize=25`, {
            headers: { 'x-goog-api-key': env.GEMINI_API_KEY },
          });
          if (!upstream.ok) {
            return {
              status: upstream.status,
              body: { error: `Gemini models fetch failed (${upstream.status})` },
            };
          }
          const raw = (await upstream.json()) as {
            models?: Array<{ name?: string; displayName?: string; supportedGenerationMethods?: string[] }>;
          };
          const models = (raw.models || [])
            .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
            .map((m) => ({
              id: (m.name || '').replace(/^models\//, ''),
              label: m.displayName || m.name || '',
            }))
            .filter((m) => m.id.startsWith('gemini-'));

          return {
            status: 200,
            body: { models, total: models.length, source: 'google-live-api' },
          };
        });

        return jsonResponse(
          result.body,
          result.status,
          { ...cors, 'X-Cache': result.hit ? 'HIT' : 'MISS' },
          'public, max-age=300, stale-while-revalidate=3600'
        );
      }

      if (url.pathname === '/chat' && request.method === 'POST') {
        return await handleChat(request, env, cors);
      }

      if (url.pathname === '/tts' && request.method === 'POST') {
        return await handleTTS(request, env, cors);
      }

      return jsonResponse({ error: 'Not found' }, 404, cors);
    } catch (error) {
      return jsonResponse(
        { error: error instanceof Error ? error.message : String(error) },
        500,
        cors
      );
    }
  },
};

async function handleChat(
  request: Request,
  env: Env,
  cors: Record<string, string>
): Promise<Response> {
  if (!env.GEMINI_API_KEY) {
    return jsonResponse(
      { error: 'GEMINI_API_KEY secret is not configured on this worker.' },
      503,
      cors
    );
  }

  let payload: {
    model?: string;
    stream?: boolean;
    contents?: unknown;
    systemInstruction?: unknown;
    generationConfig?: unknown;
  };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, cors);
  }

  if (!Array.isArray(payload.contents) || payload.contents.length === 0) {
    return jsonResponse({ error: 'Missing required "contents" array.' }, 400, cors);
  }

  const requestedModel = payload.model || env.DEFAULT_GEMINI_MODEL || DEFAULT_MODEL;
  if (!ALLOWED_MODELS.has(requestedModel)) {
    return jsonResponse(
      { error: `Unsupported model "${requestedModel}".`, allowed: Array.from(ALLOWED_MODELS) },
      400,
      cors
    );
  }

  const stream = payload.stream !== false;
  const endpoint = stream
    ? `${GEMINI_API_BASE}/models/${encodeURIComponent(requestedModel)}:streamGenerateContent?alt=sse`
    : `${GEMINI_API_BASE}/models/${encodeURIComponent(requestedModel)}:generateContent`;

  const forwardBody: Record<string, unknown> = {
    contents: payload.contents,
  };
  if (payload.systemInstruction) forwardBody.systemInstruction = payload.systemInstruction;
  if (payload.generationConfig) forwardBody.generationConfig = payload.generationConfig;

  const upstream = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'x-goog-api-key': env.GEMINI_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(forwardBody),
  });

  if (!upstream.ok) {
    const errText = await upstream.text();
    return new Response(errText, {
      status: upstream.status,
      headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      ...cors,
      'Content-Type': stream
        ? 'text/event-stream; charset=utf-8'
        : 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}

async function handleTTS(
  request: Request,
  env: Env,
  cors: Record<string, string>
): Promise<Response> {
  if (!env.GEMINI_API_KEY) {
    return jsonResponse(
      {
        error:
          'GEMINI_API_KEY secret is not configured. Desktop uses free Microsoft Edge Neural TTS natively with zero API key.',
      },
      501,
      cors
    );
  }

  let body: { text?: string; voiceName?: string; model?: string };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body.' }, 400, cors);
  }

  const text = (body.text || '').trim();
  if (!text || text.length > 4000) {
    return jsonResponse({ error: 'text must be 1..4000 characters.' }, 400, cors);
  }

  const model = body.model || env.GEMINI_TTS_MODEL || DEFAULT_TTS_MODEL;
  if (!ALLOWED_MODELS.has(model)) {
    return jsonResponse({ error: `Unsupported TTS model "${model}".` }, 400, cors);
  }

  const upstream = await fetch(
    `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'x-goog-api-key': env.GEMINI_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: body.voiceName || 'Puck' },
            },
          },
        },
      }),
    }
  );

  if (!upstream.ok) {
    const errText = await upstream.text();
    return new Response(errText, {
      status: upstream.status,
      headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      ...cors,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
