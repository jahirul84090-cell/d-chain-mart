import { NextResponse } from "next/server";

// Fixed-window rate limiter kept in process memory.
// The store runs as one Node process (server.js), so this is enough there.
// If you ever run several instances behind a load balancer, replace the Map
// with a shared store such as Redis so limits are counted across instances.
const globalStore = globalThis;
const buckets = globalStore.__rateLimitBuckets || (globalStore.__rateLimitBuckets = new Map());
const MAX_KEYS = 50000;

function sweep(now) {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

/**
 * Counts one hit against `key`.
 * Returns { ok, remaining, retryAfter } where retryAfter is in seconds.
 */
export function rateLimit(key, { limit, windowMs }) {
  const now = Date.now();
  if (buckets.size > MAX_KEYS) sweep(now);

  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;

  return {
    ok: bucket.count <= limit,
    remaining: Math.max(0, limit - bucket.count),
    retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

// Forget a key, e.g. after a successful login.
export function resetRateLimit(key) {
  buckets.delete(key);
}

// Client IP from proxy headers. Accepts a Request or a plain headers object
// (NextAuth passes the latter to `authorize`).
export function getClientIp(source) {
  const headers = source?.headers ?? source;
  const read = (name) =>
    typeof headers?.get === "function" ? headers.get(name) : headers?.[name];

  const forwarded = read("x-forwarded-for");
  const first = String(forwarded || "").split(",")[0].trim();
  return first || read("x-real-ip") || read("cf-connecting-ip") || "unknown";
}

export function tooManyRequests(retryAfter, message) {
  return NextResponse.json(
    { error: message || "Too many requests. Please try again later." },
    { status: 429, headers: { "Retry-After": String(retryAfter) } }
  );
}

/**
 * Convenience guard for route handlers.
 * Returns a 429 response when the caller is over the limit, otherwise null.
 */
export function limitRequest(request, name, { limit, windowMs, key, message }) {
  const id = key ? `${name}:${key}` : `${name}:${getClientIp(request)}`;
  const result = rateLimit(id, { limit, windowMs });
  return result.ok ? null : tooManyRequests(result.retryAfter, message);
}
