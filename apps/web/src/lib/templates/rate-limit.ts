import { ValidationError } from "@spark/db";
import { IdempotencyKeySchema } from "@spark/shared";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 10;
const IDEMPOTENCY_TTL_MS = 60_000;

export class RateLimitError extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super("Too many project creation or remix requests. Please try again shortly.");
    this.name = "RateLimitError";
    this.retryAfterSeconds = Math.max(1, retryAfterSeconds);
  }
}

interface IdempotencyEntry {
  promise: Promise<unknown>;
  expiresAt: number;
}

const globalForTemplateRateLimit = globalThis as unknown as {
  sparkCreationTimestamps?: Map<string, number[]>;
  sparkIdempotencyCache?: Map<string, IdempotencyEntry>;
};

function getRateLimitMap(): Map<string, number[]> {
  if (!globalForTemplateRateLimit.sparkCreationTimestamps) {
    globalForTemplateRateLimit.sparkCreationTimestamps = new Map();
  }
  return globalForTemplateRateLimit.sparkCreationTimestamps;
}

function getIdempotencyMap(): Map<string, IdempotencyEntry> {
  if (!globalForTemplateRateLimit.sparkIdempotencyCache) {
    globalForTemplateRateLimit.sparkIdempotencyCache = new Map();
  }
  return globalForTemplateRateLimit.sparkIdempotencyCache;
}

export function resetTemplateRateLimitState(): void {
  getRateLimitMap().clear();
  getIdempotencyMap().clear();
}

export function consumeCreationRateLimit(userId: string, now = Date.now()): void {
  const map = getRateLimitMap();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const existing = (map.get(userId) ?? []).filter((ts) => ts > cutoff);

  if (existing.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = existing[0] ?? now;
    const retryAfterSeconds = Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000);
    map.set(userId, existing);
    throw new RateLimitError(retryAfterSeconds);
  }

  existing.push(now);
  map.set(userId, existing);
}

export async function runWithCreationIdempotencyAndRateLimit<T>(params: {
  userId: string;
  route: string;
  slug: string;
  rawIdempotencyKey: string | null;
  execute: () => Promise<T>;
}): Promise<T> {
  if (params.rawIdempotencyKey === null) {
    consumeCreationRateLimit(params.userId);
    return params.execute();
  }

  const parsedKey = IdempotencyKeySchema.safeParse(params.rawIdempotencyKey);
  if (!parsedKey.success) {
    throw new ValidationError(parsedKey.error.issues[0]?.message ?? "Invalid Idempotency-Key");
  }

  const cache = getIdempotencyMap();
  const now = Date.now();
  for (const [k, entry] of cache.entries()) {
    if (entry.expiresAt <= now) {
      cache.delete(k);
    }
  }

  const cacheKey = `${params.userId}:${params.route}:${params.slug}:${parsedKey.data}`;
  const existing = cache.get(cacheKey);
  if (existing && existing.expiresAt > now) {
    return (await existing.promise) as T;
  }

  consumeCreationRateLimit(params.userId, now);

  const pendingPromise = params
    .execute()
    .then((result) => {
      const currentEntry = cache.get(cacheKey);
      if (currentEntry && currentEntry.promise === pendingPromise) {
        currentEntry.expiresAt = Date.now() + IDEMPOTENCY_TTL_MS;
      }
      return result;
    })
    .catch((err) => {
      const currentEntry = cache.get(cacheKey);
      if (currentEntry && currentEntry.promise === pendingPromise) {
        cache.delete(cacheKey);
      }
      throw err;
    });

  cache.set(cacheKey, {
    promise: pendingPromise,
    expiresAt: now + IDEMPOTENCY_TTL_MS,
  });

  return (await pendingPromise) as T;
}
