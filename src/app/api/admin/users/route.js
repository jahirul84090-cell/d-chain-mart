import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

import { requireAuthenticatedUser } from "@/lib/authCheck";

/** Mirrors the Role enum in the schema. */
const ROLES = ["USER", "ADMIN", "SUPER_ADMIN"];
const PAGE_SIZE = 10;

export async function GET(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;

  const { searchParams } = new URL(request.url);
  // Clamped, so page=0 or page=-3 cannot produce a negative skip, which Prisma
  // rejects outright.
  const page = Math.max(parseInt(searchParams.get("page")) || 1, 1);
  const requestedRole = searchParams.get("role") || "ALL";
  const search = searchParams.get("search") || "";

  // An unrecognised value used to go straight into the where clause, where
  // Prisma rejected it as an invalid enum member and the whole page 500'd.
  const role = ROLES.includes(requestedRole) ? requestedRole : "ALL";

  try {
    const where = {
      ...(role !== "ALL" && { role }),
      ...(search && {
        OR: [{ name: { contains: search } }, { email: { contains: search } }],
      }),
    };
    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          image: true,
          createdAt: true,
        },
        // Without an explicit order MySQL is free to return rows in any
        // sequence, and `skip`/`take` over an unordered set can repeat a user
        // on one page and omit them from the next. `id` breaks ties so the
        // order is total.
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      prisma.user.count({ where }),
    ]);

    return NextResponse.json(
      {
        users,
        total,
        // Returned so the client does not have to know the page size.
        totalPages: Math.max(Math.ceil(total / PAGE_SIZE), 1),
        currentPage: page,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching users:", error);
    return NextResponse.json(
      { error: "Failed to fetch users" },
      { status: 500 }
    );
  }
}

export async function PATCH(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;

  try {
    const { userId, role } = await request.json();
    if (userId === request.user.id) {
      return NextResponse.json(
        { error: "You cannot change your own role" },
        { status: 403 }
      );
    }
    if (!ROLES.includes(role)) {
      return NextResponse.json({ error: "Invalid role" }, { status: 400 });
    }

    await prisma.user.update({
      where: { id: userId },
      data: { role },
    });
    return NextResponse.json({}, { status: 200 });
  } catch (error) {
    console.error("Error updating role:", error);
    return NextResponse.json(
      { error: "Failed to update role" },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;

  try {
    const { userId } = await request.json();
    // Was `session.user.id` — `session` is not defined in this module, so
    // every delete threw a ReferenceError and came back as a 500.
    if (userId === request.user.id) {
      return NextResponse.json(
        { error: "You cannot delete your own account" },
        { status: 403 }
      );
    }

    // Order, LoanApplication and the inventory tables all reference User with
    // the default Restrict rule, so deleting a customer with any history threw
    // a raw foreign-key error. Refuse explicitly instead — a sale must not
    // disappear because someone removed the account attached to it.
    const [orderCount, loanCount, inventoryCount] = await Promise.all([
      prisma.order.count({ where: { userId } }),
      prisma.loanApplication.count({ where: { userId } }),
      prisma.inventoryProduct.count({ where: { ownerId: userId } }),
    ]);

    if (orderCount || loanCount || inventoryCount) {
      return NextResponse.json(
        {
          error:
            "This user has orders, loans or inventory attached and cannot be deleted. Block the account instead.",
        },
        { status: 409 }
      );
    }

    // Cart, Wishlist, Account and Session cascade on their own; reviews and
    // addresses do not, so clear them here.
    await prisma.$transaction([
      prisma.reviewImage.deleteMany({ where: { review: { userId } } }),
      prisma.review.deleteMany({ where: { userId } }),
      prisma.address.deleteMany({ where: { userId } }),
      prisma.user.delete({ where: { id: userId } }),
    ]);

    return NextResponse.json({}, { status: 200 });
  } catch (error) {
    console.error("Error deleting user:", error);
    return NextResponse.json(
      { error: "Failed to delete user" },
      { status: 500 }
    );
  }
}
