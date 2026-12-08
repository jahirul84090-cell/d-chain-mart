import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

const publicPaths = ["/auth/login", "/auth/error"];

/**
 * Routes reachable without a session.
 *
 * Anything not listed here requires a token. Note that a token only proves a
 * session exists — it says nothing about role, so every /api/admin/* handler
 * still runs its own authorisation check (see lib/authCheck.js). Middleware is
 * the outer gate, never the only one.
 */
const publicApiPaths = [
  // Storefront reads. These serve the catalogue to anonymous visitors, which is
  // why the product handlers project cost columns out for non-staff callers —
  // see lib/productSelect.js.
  { path: "/api/admin/product", method: "GET" },
  { path: "/api/admin/categories", method: "GET" },
  { path: "/api/admin/product/related", method: "GET" },
  { path: "/api/admin/categories/categoryproduct", method: "GET" },
  { path: "/api/admin/product/", method: "GET", prefix: true },

  // Sign-in, signup, OTP and password reset. Necessarily open, and therefore
  // rate limited in the handlers themselves — see lib/rateLimit.js.
  //
  // ⚠ This is a *prefix* match, and it has to be: NextAuth owns a whole family
  // of paths under /api/auth (signin, callback/*, session, csrf, providers,
  // signout, _log) that cannot be enumerated stably. The consequence is that
  // anything anyone drops into src/app/api/auth/ becomes reachable with no
  // session at all, whatever the handler was written to assume.
  //
  // That is not hypothetical: /api/auth/imagekit was added here and published
  // imagekit.getAuthenticationParameters() — a valid upload signature for the
  // store's media account — to the open internet.
  //
  // Do not add application endpoints under /api/auth. Anything that is not part
  // of the NextAuth handshake or an unauthenticated credential flow belongs on
  // its own path, where the default (session required) applies.
  { path: "/api/auth", method: "ALL", prefix: true },

  // Reserved for SSLCommerz callbacks: the gateway posts server-to-server and
  // cannot carry a session cookie. No handler exists under this prefix yet, so
  // the entry currently matches nothing. Whoever adds one must verify the
  // gateway signature inside the handler — being on this list means the request
  // arrives unauthenticated by design.
  { path: "/api/payment/sslcommerz", method: "ALL", prefix: true },
];

function isPublicApi(pathname, method) {
  return publicApiPaths.some((api) => {
    const methodMatches = api.method === "ALL" || api.method === method;
    const pathMatches = api.prefix
      ? pathname.startsWith(api.path)
      : pathname === api.path;
    return methodMatches && pathMatches;
  });
}

export async function middleware(req) {
  try {
    const { pathname } = req.nextUrl;
    const { method } = req;
    const isApiRequest = pathname.startsWith("/api/");

    if (publicPaths.includes(pathname) || isPublicApi(pathname, method)) {
      return NextResponse.next();
    }

    const token = await getToken({ req });

    if (!token) {
      // An API caller gets a status code it can act on. Redirecting a `fetch`
      // to the login page hands it a 200 and an HTML body, so `res.json()`
      // throws a syntax error and the real cause — an expired session — never
      // reaches the user.
      if (isApiRequest) {
        return NextResponse.json(
          { error: "Authentication required.", code: "UNAUTHENTICATED" },
          { status: 401 }
        );
      }

      return NextResponse.redirect(new URL("/auth/login", req.url));
    }

    if (pathname.startsWith("/dashboard") && token.role !== "SUPER_ADMIN") {
      return NextResponse.redirect(new URL("/", req.url));
    }

    return NextResponse.next();
  } catch (error) {
    // Failing closed: an error evaluating the token must not admit the request.
    if (req.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Authentication could not be verified." },
        { status: 401 }
      );
    }

    return NextResponse.redirect(
      new URL("/auth/error?error=MiddlewareError", req.url)
    );
  }
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/profile/:path*",
    "/details",
    "/orders",
    "/checkout",
    "/cart",
    "/loans/:path*",
    "/wishlist",
    "/api/:path*",
    "/auth/login",
    "/auth/error",
  ],
};
