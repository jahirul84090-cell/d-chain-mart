// prisma/seed-orders.js — payment methods, delivery fees, dummy customers and 30 orders
// Run AFTER prisma/seed.js (needs products):  node prisma/seed-orders.js
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const paymentMethods = [
  { name: "Cash on Delivery", isCashOnDelivery: true, accountNumber: null, instructions: "Pay the delivery man in cash when you receive the product." },
  { name: "bKash", isCashOnDelivery: false, accountNumber: "01700-000000", instructions: "Send Money to 01700-000000 (Personal). Put your order number in the reference and enter the TrxID at checkout." },
  { name: "Nagad", isCashOnDelivery: false, accountNumber: "01800-000000", instructions: "Send Money to 01800-000000 (Personal) and enter the Transaction ID at checkout." },
  { name: "Rocket", isCashOnDelivery: false, accountNumber: "01900-0000002", instructions: "Send Money to 01900-0000002 and enter the TxnID at checkout." },
  { name: "Bank Transfer", isCashOnDelivery: false, accountNumber: "DBBL A/C 123.456.7890", instructions: "Dutch-Bangla Bank, D Chin Mart, A/C 123.456.7890, Dhanmondi Branch. Send the deposit slip to support." },
];

const deliveryFees = [
  { country: "Bangladesh", city: "Dhaka", amount: 60 },
  { country: "Bangladesh", city: "Chattogram", amount: 120 },
  { country: "Bangladesh", city: "Sylhet", amount: 120 },
  { country: "Bangladesh", city: "Rajshahi", amount: 120 },
  { country: "Bangladesh", city: "Khulna", amount: 120 },
];
const OUTSIDE_FEE = 120;

const customers = [
  { name: "Rahim Uddin", email: "rahim.demo@example.com", phone: "01711-111111", street: "House 12, Road 5, Dhanmondi", city: "Dhaka", zip: "1205" },
  { name: "Karim Hossain", email: "karim.demo@example.com", phone: "01822-222222", street: "45 Agrabad C/A", city: "Chattogram", zip: "4100" },
  { name: "Nusrat Jahan", email: "nusrat.demo@example.com", phone: "01933-333333", street: "Flat 3B, Mirpur 10", city: "Dhaka", zip: "1216" },
  { name: "Tanvir Ahmed", email: "tanvir.demo@example.com", phone: "01544-444444", street: "Zindabazar Main Road", city: "Sylhet", zip: "3100" },
  { name: "Sadia Islam", email: "sadia.demo@example.com", phone: "01655-555555", street: "Shaheb Bazar", city: "Rajshahi", zip: "6000" },
  { name: "Mahmudul Hasan", email: "mahmud.demo@example.com", phone: "01366-666666", street: "KDA Avenue", city: "Khulna", zip: "9100" },
  { name: "Farhana Akter", email: "farhana.demo@example.com", phone: "01777-777777", street: "Sector 7, Uttara", city: "Dhaka", zip: "1230" },
  { name: "Arif Chowdhury", email: "arif.demo@example.com", phone: "01888-888888", street: "Kandirpar", city: "Cumilla", zip: "3500" },
];

const couriers = ["Pathao", "Steadfast", "RedX", "Sundarban"];
const ORDER_COUNT = 30;

let seed = 7;
const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
const randInt = (min, max) => Math.floor(rand() * (max - min + 1)) + min;
const pick = (arr) => arr[randInt(0, arr.length - 1)];

function pickStatus() {
  const r = rand();
  if (r < 0.45) return "DELIVERED";
  if (r < 0.6) return "SHIPPED";
  if (r < 0.75) return "PROCESSING";
  if (r < 0.9) return "PENDING";
  return "CANCELLED";
}

async function main() {
  // 1. Payment methods
  const pm = {};
  for (const m of paymentMethods) {
    pm[m.name] = await prisma.paymentMethod.upsert({ where: { name: m.name }, update: {}, create: m });
  }

  // 2. Delivery fees
  for (const f of deliveryFees) {
    await prisma.deliveryFee.upsert({
      where: { country_city: { country: f.country, city: f.city } },
      update: {},
      create: f,
    });
  }

  // 3. Customers with a default address
  const users = [];
  for (const c of customers) {
    const user = await prisma.user.upsert({
      where: { email: c.email },
      update: {},
      create: { name: c.name, email: c.email, phoneNumber: c.phone, role: "USER", emailVerified: true },
    });
    let address = await prisma.address.findFirst({ where: { userId: user.id, isDefault: true } });
    if (!address) {
      address = await prisma.address.create({
        data: {
          userId: user.id,
          recipientName: c.name,
          street: c.street,
          city: c.city,
          zipCode: c.zip,
          country: "Bangladesh",
          phoneNumber: c.phone,
          isDefault: true,
        },
      });
    }
    users.push({ user, address });
  }

  // 4. Orders
  const products = await prisma.product.findMany({ where: { isActive: true } });
  if (!products.length) throw new Error("No products found. Run prisma/seed.js first.");

  const methodNames = Object.keys(pm);
  let created = 0;

  for (let i = 1; i <= ORDER_COUNT; i++) {
    const transactionNumber = `DCM-SEED-${String(i).padStart(4, "0")}`;
    if (await prisma.order.findUnique({ where: { transactionNumber } })) continue;

    const { user, address } = pick(users);
    const method = pm[pick(methodNames)];
    const status = pickStatus();
    const createdAt = new Date(Date.now() - randInt(0, 60) * 86400000 - randInt(0, 23) * 3600000);

    // 1–3 different products per order
    const chosen = [...products].sort(() => rand() - 0.5).slice(0, randInt(1, 3));
    const items = chosen.map((p) => {
      const quantity = p.price > 50000 ? 1 : randInt(1, 2);
      const sizes = p.availableSizes ? p.availableSizes.split(",") : [];
      const colors = p.availableColors ? p.availableColors.split(",") : [];
      return {
        productId: p.id,
        quantity,
        pricePaid: p.price,
        sellingPrice: p.price,
        buyingPrice: p.buyingPrice,
        totalRevenue: p.price * quantity,
        totalCost: p.buyingPrice * quantity,
        totalProfit: (p.price - p.buyingPrice) * quantity,
        productSnapshot: {
          name: p.name,
          slug: p.slug,
          mainImage: p.mainImage,
          price: p.price,
          selectedSize: sizes.length ? pick(sizes) : null,
          selectedColor: colors.length ? pick(colors) : null,
        },
        createdAt,
      };
    });

    const fee = deliveryFees.find((f) => f.city === address.city)?.amount ?? OUTSIDE_FEE;
    const subtotal = items.reduce((s, it) => s + it.totalRevenue, 0);
    const isPaid = status === "DELIVERED" || (!method.isCashOnDelivery && status !== "CANCELLED" && status !== "PENDING");
    const shipped = status === "SHIPPED" || status === "DELIVERED";

    await prisma.order.create({
      data: {
        userId: user.id,
        shippingAddressId: address.id,
        paymentMethodId: method.id,
        paymentMethodName: method.name,
        transactionNumber,
        status,
        isPaid,
        orderTotal: subtotal + fee,
        deliveryFee: fee,
        shippingSnapshot: {
          recipientName: address.recipientName,
          phoneNumber: address.phoneNumber,
          street: address.street,
          city: address.city,
          zipCode: address.zipCode,
          country: address.country,
        },
        customerNote: i % 5 === 0 ? "Please call before delivery." : null,
        courierName: shipped ? pick(couriers) : null,
        trackingNumber: shipped ? `TRK${randInt(100000, 999999)}` : null,
        cancelledAt: status === "CANCELLED" ? createdAt : null,
        cancelReason: status === "CANCELLED" ? "Customer changed mind" : null,
        createdAt,
        items: { create: items },
      },
    });

    // Count sales and take stock for orders that were not cancelled.
    if (status !== "CANCELLED") {
      for (const it of items) {
        // Guarded exactly like the real checkout, so seeding an order for a
        // product with less stock than it sells cannot push stock negative.
        const { count } = await prisma.product.updateMany({
          where: { id: it.productId, stockAmount: { gte: it.quantity } },
          data: { totalSales: { increment: it.quantity }, stockAmount: { decrement: it.quantity } },
        });
        if (count === 0) continue;

        await prisma.stockLedger.create({
          // SALE rows are negative everywhere else in the app (see
          // restockOrder in lib/order-status), so the ledger adds up.
          data: { productId: it.productId, type: "SALE", quantity: -it.quantity, note: `Order ${transactionNumber}`, createdAt },
        });
      }
    }
    created++;
  }

  console.log(`Payment methods: ${paymentMethods.length}, delivery fees: ${deliveryFees.length}, customers: ${customers.length}`);
  console.log(`Seeded ${created} orders`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());