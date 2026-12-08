import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

// Auth pages are public; they are matched only to add noindex headers.
// The cart page is public too: guests can fill a cart and sign in at checkout.
const publicPagePrefixes = ["/auth/", "/cart"];

const publicApiPaths = [
  { path: "/api/admin/product", method: "GET" },
  { path: "/api/admin/categories", method: "GET" },
  { path: "/api/admin/product/related", method: "GET" },
  { path: "/api/admin/categories/categoryproduct", method: "GET" },
  { path: "/api/admin/product/", method: "GET", prefix: true },
  { path: "/api/auth", method: "ALL", prefix: true },
  { path: "/api/contact", method: "POST" },
  // Visitors can build a cart before signing in (it lives in their browser).
  { path: "/api/cart/guest", method: "POST" },
  // Scheduled jobs sign in with CRON_SECRET, checked by the route itself.
  { path: "/api/cron/", method: "ALL", prefix: true },
  // One-click unsubscribe from a campaign email. The signed token in the URL
  // is the proof of identity, so no session is needed or wanted: a customer
  // must be able to stop the email without signing in.
  { path: "/api/unsubscribe/", method: "POST", prefix: true },
];

// Pages that must never appear in search results.
const noIndexPrefixes = [
  "/dashboard",
  "/profile",
  "/details",
  "/orders",
  "/checkout",
  "/cart",
  "/wishlist",
  "/loans",
  "/auth",
];

function withNoIndex(response, pathname) {
  if (noIndexPrefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

export async function middleware(req) {
  const { pathname, search } = req.nextUrl;
  const { method } = req;
  const isApi = pathname.startsWith("/api/");

  try {
    const isPublicPath = publicPagePrefixes.some((p) => pathname.startsWith(p));
    const isPublicApi = publicApiPaths.some((api) => {
      const isMethodMatch = api.method === "ALL" || api.method === method;
      const isPathMatch = api.prefix
        ? pathname.startsWith(api.path)
        : pathname === api.path;
      return isMethodMatch && isPathMatch;
    });

    if (isPublicPath || isPublicApi) {
      return withNoIndex(NextResponse.next(), pathname);
    }

    const token = await getToken({ req });

    if (!token || !token.id) {
      if (isApi) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      // Send the user back to where they were after signing in.
      const loginUrl = new URL("/auth/login", req.url);
      loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`);
      return NextResponse.redirect(loginUrl);
    }

    // Staff (ADMIN, SUPER_ADMIN) use the dashboard; only SUPER_ADMIN manages customers.
    const isStaff = token.role === "ADMIN" || token.role === "SUPER_ADMIN";
    if (pathname.startsWith("/dashboard") && !isStaff) {
      return NextResponse.redirect(new URL("/", req.url));
    }
    if (pathname.startsWith("/dashboard/users") && token.role !== "SUPER_ADMIN") {
      return NextResponse.redirect(new URL("/dashboard", req.url));
    }

    return withNoIndex(NextResponse.next(), pathname);
  } catch (error) {
    if (isApi) {
      return NextResponse.json(
        { error: "Internal server error" },
        { status: 500 }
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
    "/orders/:path*",
    "/checkout",
    "/cart",
    "/loans/:path*",
    "/wishlist",
    "/api/:path*",
    "/auth/:path*",
  ],
};
