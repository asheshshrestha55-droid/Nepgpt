import { createHash } from 'node:crypto';
import { isIP } from 'node:net';

type RateLimitOptions = {
  limit?: number;
  windowMs?: number;
  maxEntries?: number;
  now?: () => number;
};

type RateLimitDecision = {
  allowed: boolean;
  retryAfterSeconds: number;
};

type WindowEntry = {
  count: number;
  resetAt: number;
};

/**
 * Creates a bounded, per-client fixed-window limiter.
 *
 * Render documents that the first address in X-Forwarded-For is the client
 * address it adds. Only that first value is used; invalid/missing values share
 * a conservative fallback bucket. IPs are hashed before being kept in memory.
 *
 * This is process-local protection: counts reset on restart and are not shared
 * across multiple instances. Use a distributed store if the service scales out.
 */
export function createChatRateLimiter(options: RateLimitOptions = {}) {
  const limit = options.limit ?? 10;
  const windowMs = options.windowMs ?? 60_000;
  const maxEntries = options.maxEntries ?? 10_000;
  const now = options.now ?? Date.now;
  const windows = new Map<string, WindowEntry>();

  return function consume(request: Request): RateLimitDecision {
    const forwardedFor = request.headers.get('x-forwarded-for');
    const firstAddress = forwardedFor?.split(',')[0]?.trim() ?? '';
    const clientIdentity = isIP(firstAddress) ? firstAddress : 'unknown-client';
    const key = createHash('sha256').update(clientIdentity).digest('hex');
    const currentTime = now();
    let entry = windows.get(key);

    if (!entry || currentTime >= entry.resetAt) {
      if (!entry && windows.size >= maxEntries) {
        for (const [storedKey, storedEntry] of windows) {
          if (currentTime >= storedEntry.resetAt) windows.delete(storedKey);
        }
      }
      if (!entry && windows.size >= maxEntries) {
        return { allowed: false, retryAfterSeconds: 1 };
      }
      entry = { count: 0, resetAt: currentTime + windowMs };
      windows.set(key, entry);
    }

    if (entry.count >= limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - currentTime) / 1000)),
      };
    }

    entry.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  };
}

const chatRateLimiter = createChatRateLimiter();

export function consumeChatRateLimit(request: Request): RateLimitDecision {
  return chatRateLimiter(request);
}
