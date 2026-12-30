/**
 * In-memory TTL cache + concurrent request deduplication (zero duplicate fetches).
 * Used for release metadata and optional Cloudflare Worker proxy calls.
 */

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
  staleUntil: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

export async function cachedFetchJson<T>(
  url: string,
  options: {
    ttlMs?: number;
    staleMs?: number;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const ttlMs = options.ttlMs ?? 5 * 60 * 1000;
  const staleMs = options.staleMs ?? 30 * 60 * 1000;
  const now = Date.now();
  const cached = memoryCache.get(url) as CacheEntry<T> | undefined;

  if (cached && now < cached.expiresAt) {
    return cached.data;
  }

  // Deduplicate concurrent identical requests
  const existing = inflightRequests.get(url) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }

  const reqPromise = fetch(url, { signal: options.signal })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as T;
      memoryCache.set(url, {
        data,
        expiresAt: Date.now() + ttlMs,
        staleUntil: Date.now() + staleMs,
      });
      return data;
    })
    .finally(() => {
      inflightRequests.delete(url);
    });

  // Stale-while-revalidate: return stale immediately and refresh in background
  if (cached && now < cached.staleUntil) {
    reqPromise.catch(() => {});
    return cached.data;
  }

  inflightRequests.set(url, reqPromise);
  return reqPromise;
}

export const RELEASE_TAG = 'v1.2.0';
export const RELEASE_BASE = `https://github.com/DwijKansagara/heyclicky/releases/download/${RELEASE_TAG}`;
export const INSTALLER_URL = `${RELEASE_BASE}/HeyClicky-Setup-x64.exe`;
export const PORTABLE_URL = `${RELEASE_BASE}/HeyClicky-Windows-Portable.zip`;
export const REPO_URL = 'https://github.com/DwijKansagara/heyclicky';
