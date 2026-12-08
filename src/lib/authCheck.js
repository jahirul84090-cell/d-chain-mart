import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "./auth";
import { prisma } from "./prisma";

/**
 * Roles allowed through this guard.
 *
 * Kept as a list rather than an inline `!==` so that widening access later is a
 * one-line change in one place instead of a grep across every admin route.
 */
const ADMIN_ROLES = ["SUPER_ADMIN"];

/**
 * Guard for the /api/admin/* surface.
 *
 * Contract: resolves to `null` when the caller may proceed, or to a
 * NextResponse the route must return as-is. Every call site is
 *
 *   const authCheck = await requireAuthenticatedUser(request);
 *   if (authCheck) return authCheck;
 *
 * so the null-means-allowed shape has to stay stable.
 *
 * The role check deliberately applies to *every* method. It used to be gated on
 * `["POST", "PUT", "DELETE", "GET"].includes(request.method)`, which omitted
 * PATCH: the condition was false for a PATCH, so the function fell through to
 * `return null` and admitted any signed-in customer. That opened
 * `PATCH /api/admin/users` — which writes `role` — to anyone with an account.
 * Self-promotion was blocked by the `userId === request.user.id` check in that
 * route, but promoting a second account the attacker owned was not, so the path
 * to SUPER_ADMIN was two ordinary signups. It also exposed the PATCH handlers on
 * /api/admin/product (prices), /api/admin/orders, /api/admin/orders/[id],
 * /api/admin/categories, /api/admin/delivery-fees and /api/reviews/[id].
 *
 * Enumerating methods is the wrong shape for the check regardless of which ones
 * are listed: a handler added later inherits whatever the list happens to say.
 * Authorisation here is a property of the caller, not of the verb.
 *
 * Denials return JSON status codes. They previously returned
 * `NextResponse.redirect` to the login page *and* cleared the session cookie,
 * which broke two things: a `fetch()` follows the 302 and hands the caller an
 * HTML login page, so `res.json()` threw a parse error instead of surfacing the
 * real reason; and clearing the cookie signed a legitimate customer out of the
 * storefront merely because the UI touched an admin endpoint.
 */
export async function requireAuthenticatedUser(request) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Authentication required.", code: "UNAUTHENTICATED" },
        { status: 401 }
      );
    }

    // Re-read the role from the database rather than trusting the JWT copy: a
    // demotion has to take effect on the next request, not whenever the token
    // happens to be reissued.
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, role: true },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Authentication required.", code: "UNAUTHENTICATED" },
        { status: 401 }
      );
    }

    if (!ADMIN_ROLES.includes(user.role)) {
      return NextResponse.json(
        { error: "You do not have access to this resource.", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    // Consumed by routes that need the acting admin's id — /api/admin/users
    // PATCH reads it to refuse a self-role-change.
    request.user = user;
    return null;
  } catch (error) {
    console.error("requireAuthenticatedUser failed:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
