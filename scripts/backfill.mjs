// One-off data backfill for the production hardening release.
// Run once after the database schema has been updated:
//
//   npm run db:backfill
//
// It is safe to run again: each step only touches rows that still need it.
//   1. Orders get a frozen copy of their delivery details and payment method.
//   2. National ID numbers on loan applications are encrypted, and their last
//      four digits are stored separately for staff search.
//   3. Invoices saved with a placeholder link are pointed at the real PDF.
//
// Requires DATABASE_URL and the same DATA_ENCRYPTION_KEY / NEXTAUTH_SECRET
// the website runs with (the NID encryption key is derived from them).

import { Prisma, PrismaClient } from "@prisma/client";
import { createCipheriv, createHash, randomBytes } from "crypto";

const prisma = new PrismaClient();
const PREFIX = "enc:v1:";

function encryptionKey() {
  const secret = process.env.DATA_ENCRYPTION_KEY || process.env.NEXTAUTH_SECRET;
  if (!secret) {
    throw new Error("Set DATA_ENCRYPTION_KEY (or NEXTAUTH_SECRET) before running the backfill.");
  }
  return createHash("sha256").update(`field-encryption:${secret}`).digest();
}

// Must stay identical to encryptField() in src/lib/field-crypto.js.
function encrypt(plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  return `${PREFIX}${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${data.toString("base64url")}`;
}

async function backfillOrders() {
  let updated = 0;
  for (;;) {
    const orders = await prisma.order.findMany({
      where: { shippingSnapshot: { equals: Prisma.DbNull } },
      include: {
        shippingAddress: true,
        user: { select: { name: true } },
        paymentMethod: { select: { name: true } },
      },
      take: 200,
    });
    if (orders.length === 0) break;

    for (const order of orders) {
      const a = order.shippingAddress;
      await prisma.order.update({
        where: { id: order.id },
        data: {
          shippingSnapshot: {
            name: a?.recipientName || order.user?.name || null,
            phone: a?.phoneNumber || null,
            street: a?.street || null,
            city: a?.city || null,
            state: a?.state || null,
            zipCode: a?.zipCode || null,
            country: a?.country || null,
          },
          ...(order.paymentMethodName ? {} : { paymentMethodName: order.paymentMethod?.name || null }),
        },
      });
      updated += 1;
    }
  }
  console.log(`Orders: delivery details saved on ${updated} order(s).`);
}

async function backfillNationalIds() {
  const loans = await prisma.loanApplication.findMany({
    where: { nidNumber: { not: null }, NOT: { nidNumber: { startsWith: PREFIX } } },
    select: { id: true, nidNumber: true },
  });
  for (const loan of loans) {
    const plain = String(loan.nidNumber).trim();
    if (!plain) continue;
    await prisma.loanApplication.update({
      where: { id: loan.id },
      data: { nidNumber: encrypt(plain), nidLast4: plain.slice(-4) },
    });
  }
  console.log(`Loans: encrypted ${loans.length} national ID number(s).`);
}

async function fixInvoiceLinks() {
  const invoices = await prisma.invoice.findMany({
    where: { NOT: { invoiceUrl: { startsWith: "/api/admin/invoices/" } } },
    select: { id: true },
  });
  for (const invoice of invoices) {
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { invoiceUrl: `/api/admin/invoices/${invoice.id}/pdf` },
    });
  }
  console.log(`Invoices: fixed ${invoices.length} link(s).`);
}

// Optional (run with: npm run db:backfill -- --emi-orders).
// Creates the missing order for EMI loans that became active before orders
// were created automatically. These products were already handed over, so
// the orders are created as DELIVERED; stock is not touched.
async function createMissingEmiOrders() {
  const round = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const loans = await prisma.loanApplication.findMany({
    where: { orderId: null, status: { in: ["ACTIVE", "COMPLETED"] } },
    include: {
      user: { select: { name: true, phoneNumber: true } },
      product: { omit: { buyingPrice: false } },
    },
  });

  for (const loan of loans) {
    const ref = String(loan.id).replace(/-/g, "").slice(0, 8).toUpperCase();
    const price = round(loan.productPrice);
    const cost = round(loan.product?.buyingPrice || 0);
    await prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          userId: loan.userId,
          status: "DELIVERED",
          isPaid: loan.status === "COMPLETED",
          createdAt: loan.approvedAt || loan.appliedAt,
          orderTotal: price,
          deliveryFee: 0,
          paymentMethodName: `EMI · ${loan.tenureMonths} months`,
          transactionNumber: `EMI_${ref}_${Date.now()}`,
          customerNote: `EMI purchase, loan EMI-${ref}`,
          shippingSnapshot: {
            name: loan.applicantName || loan.user?.name || null,
            phone: loan.user?.phoneNumber || null,
            street: loan.applicantAddress || null,
            city: null,
            state: null,
            zipCode: null,
            country: "Bangladesh",
          },
          items: {
            create: [
              {
                productId: loan.productId,
                quantity: 1,
                pricePaid: price,
                sellingPrice: price,
                buyingPrice: cost,
                totalRevenue: price,
                totalCost: cost,
                totalProfit: cost > 0 ? round(price - cost) : 0,
                productSnapshot: {
                  name: loan.product?.name || "Product",
                  price,
                  selectedSize: loan.selectedSize || null,
                  selectedColor: loan.selectedColor || null,
                  image: loan.product?.mainImage || null,
                  slug: loan.product?.slug || null,
                },
              },
            ],
          },
        },
      });
      await tx.loanApplication.update({ where: { id: loan.id }, data: { orderId: order.id } });
    });
  }
  console.log(`EMI: created ${loans.length} missing order(s).`);
}

try {
  if (process.argv.includes("--emi-orders")) await createMissingEmiOrders();
  await backfillOrders();
  await backfillNationalIds();
  await fixInvoiceLinks();
  console.log("Backfill finished.");
} catch (error) {
  console.error("Backfill failed:", error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
