"use client";

export const ApiCacheTTL = {
  realtime: 3_000,
  short: 5_000,
  medium: 15_000,
  long: 60_000,
} as const;

const DEFAULT_TTL_MS = ApiCacheTTL.short;

type CacheEntry = {
  data: unknown;
  expiresAt: number;
};

type FetchResult = {
  ok: boolean;
  status: number;
  data: unknown;
};

const cacheStore = new Map<string, CacheEntry>();
const inflightRequests = new Map<string, Promise<FetchResult>>();

export interface CachedFetchInit extends RequestInit {
  ttlMs?: number;
  force?: boolean;
}

const isCacheable = (init: CachedFetchInit): boolean => {
  const method = (init.method || "GET").toUpperCase();
  return method === "GET" && !init.body;
};

const buildResponse = (result: FetchResult): Response =>
  new Response(result.data == null ? null : JSON.stringify(result.data), {
    status: result.status,
    headers: { "Content-Type": "application/json" },
  });

export async function cachedFetch(
  input: string,
  init: CachedFetchInit = {},
): Promise<Response> {
  const { ttlMs = DEFAULT_TTL_MS, force = false, ...requestInit } = init;

  if (!isCacheable(init) || ttlMs <= 0) {
    return fetch(input, requestInit);
  }

  const key = `GET ${input}`;

  if (!force) {
    const entry = cacheStore.get(key);
    if (entry && entry.expiresAt > Date.now()) {
      return buildResponse({ ok: true, status: 200, data: entry.data });
    }
  }

  const pending = inflightRequests.get(key);
  if (pending) {
    return buildResponse(await pending);
  }

  const request = (async (): Promise<FetchResult> => {
    const response = await fetch(input, requestInit);
    const data = await response.json().catch(() => null);
    if (response.ok) {
      cacheStore.set(key, { data, expiresAt: Date.now() + ttlMs });
    }
    return { ok: response.ok, status: response.status, data };
  })();

  inflightRequests.set(key, request);

  try {
    return buildResponse(await request);
  } finally {
    inflightRequests.delete(key);
  }
}

export function invalidateApiCache(match?: string | RegExp): void {
  if (!match) {
    cacheStore.clear();
    inflightRequests.clear();
    return;
  }

  for (const key of Array.from(cacheStore.keys())) {
    const hit =
      typeof match === "string" ? key.includes(match) : match.test(key);
    if (hit) cacheStore.delete(key);
  }
}

export function primeApiCache(
  input: string,
  data: unknown,
  ttlMs: number = DEFAULT_TTL_MS,
): void {
  cacheStore.set(`GET ${input}`, { data, expiresAt: Date.now() + ttlMs });
}
