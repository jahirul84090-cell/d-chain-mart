/**
 * Fixed-cost sliding-window rate limiter for the unauthenticated API surface.
 *
 * `/api/auth/*` is whitelisted as public in src/middleware.js, so these routes
 * are reachable by anyone on the internet with no session. Nothing in the
 * project throttled them: `/api/auth/reset-password` accepted unlimited 6-digit
 * OTP guesses against a code that stayed valid for ten minutes and was not
 * cleared on a wrong answer, which is an account-takeover path that needs no
 * credentials at all. `/api/auth/forgot-password` was likewise an unbounded
 * trigger for outbound mail.
 *
 * State lives in this process. That is deliberate: it needs no schema change and
 * no new infrastructure, so it can ship immediately. The consequences to know:
 *
 *   - Counters reset when the process restarts. For OTP verification this does
 *     not reopen the hole, because exhausting the attempt budget also clears
 *     `otpCode` in the database (see consumeOtpAttempt in ./otp) — the durable
 *     half of the defence survives a restart.
 *   - With more than one instance behind a load balancer each holds its own
 *     counters, so the effective limit multiplies by the instance count. The app
 *     currently serves from a single `node server.js` process (see server.js),
 *     so that is accurate today. Moving to multiple instances means backing this
 *     with Redis; the call sites would not change.
 */

// Survives hot-reload in development the same way ./prisma does, so counters are
// not silently cleared on every file save.
const globalForRateLimit = global;

const store = globalForRateLimit.__rateLimitStore || new Map();

if (process.env.NODE_ENV !== "production") {
  globalForRateLimit.__rateLimitStore = store;
}

// Bounds memory if a flood arrives with a high-cardinality key (one entry per
// spoofed IP). Eviction is oldest-first and only affects keys already idle.
const MAX_TRACKED_KEYS = 20000;

function sweep(now) {
  for (const [key, entry] of store) {
    if (entry.resetAt <= now) store.delete(key);
  }
}

/**
 * Records one attempt against `key` and reports whether it is allowed.
 *
 * @param {string} key      Caller identity, scoped by purpose — see rateLimitKey.
 * @param {object} options
 * @param {number} options.limit    Attempts permitted per window.
 * @param {number} options.windowMs Window length in milliseconds.
 * @returns {{allowed: boolean, remaining: number, retryAfter: number}}
 *          `retryAfter` is whole seconds until the window rolls over, suitable
 *          for the Retry-After header.
 */
export function hitRateLimit(key, { limit, windowMs }) {
  const now = Date.now();
  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    if (store.size >= MAX_TRACKED_KEYS) sweep(now);

    // Still full of live windows after a sweep: drop the entry closest to
    // expiry rather than growing without bound.
    if (store.size >= MAX_TRACKED_KEYS) {
      let oldestKey;
      let oldestResetAt = Infinity;
      for (const [candidate, entry] of store) {
        if (entry.resetAt < oldestResetAt) {
          oldestResetAt = entry.resetAt;
          oldestKey = candidate;
        }
      }
      if (oldestKey !== undefined) store.delete(oldestKey);
    }

    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, retryAfter: 0 };
  }

  existing.count += 1;

  if (existing.count > limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  return {
    allowed: true,
    remaining: limit - existing.count,
    retryAfter: 0,
  };
}

/**
 * Clears a key's window. Call on the success path so that, for example, a
 * customer who mistypes an OTP twice and then gets it right is not left with a
 * spent budget.
 */
export function resetRateLimit(key) {
  store.delete(key);
}

/**
 * Best-effort client address, for limiting attempts that are not tied to a
 * single account (an attacker cycling many emails from one host).
 *
 * Trusts the proxy headers because the app runs behind one. They are
 * caller-controlled and therefore spoofable, so an IP limit is a speed bump on
 * volume, never the only control — every sensitive route below is also limited
 * on a value the attacker cannot rotate, such as the target email.
 */
export function getClientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  return request.headers.get("x-real-ip") || "unknown";
}

/**
 * Builds a namespaced key. The scope prefix keeps budgets independent, so
 * failed password resets cannot exhaust a legitimate signup's allowance.
 */
export function rateLimitKey(scope, identifier) {
  return `${scope}:${String(identifier).trim().toLowerCase()}`;
}

/** 429 with the standard header, in the error shape the routes already use. */
export function tooManyRequests(message, retryAfter) {
  return Response.json(
    { error: message, code: "RATE_LIMITED", retryAfter },
    { status: 429, headers: { "Retry-After": String(retryAfter) } }
  );
}
