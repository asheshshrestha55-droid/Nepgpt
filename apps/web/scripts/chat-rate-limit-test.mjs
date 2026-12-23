import assert from 'node:assert/strict';
import { createChatRateLimiter } from '../lib/chat-rate-limit.ts';

let currentTime = 1_000;
const limiter = createChatRateLimiter({
  limit: 3,
  windowMs: 60_000,
  maxEntries: 10,
  now: () => currentTime,
});
const request = (ip) => new Request('https://nepgpt.example/api/chat', {
  headers: ip ? { 'x-forwarded-for': ip } : {},
});

for (let i = 0; i < 3; i += 1) {
  assert.equal(limiter(request('198.51.100.10, 10.0.0.1')).allowed, true);
}
const blocked = limiter(request('198.51.100.10, 10.0.0.2'));
assert.equal(blocked.allowed, false, 'requests over the per-IP limit should be rejected');
assert.equal(blocked.retryAfterSeconds, 60, 'blocked requests should receive the remaining window');

assert.equal(limiter(request('198.51.100.11')).allowed, true, 'another client should have a separate limit');
currentTime += 60_000;
assert.equal(limiter(request('198.51.100.10')).allowed, true, 'the limit should reset after the window');

const unknownLimiter = createChatRateLimiter({ limit: 1, now: () => currentTime });
assert.equal(unknownLimiter(request(undefined)).allowed, true);
assert.equal(unknownLimiter(request('not-an-ip')).allowed, false, 'missing and invalid IPs should share a conservative bucket');

const boundedLimiter = createChatRateLimiter({ limit: 1, maxEntries: 1, now: () => currentTime });
assert.equal(boundedLimiter(request('198.51.100.20')).allowed, true);
assert.equal(boundedLimiter(request('198.51.100.21')).allowed, false, 'new clients should fail closed when the bounded map is full');

console.log('PASS chat rate limiter enforces per-client windows, reset, fallback, and bounded storage');
