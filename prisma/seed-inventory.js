// prisma/seed-inventory.js — dummy inventory products + 6 months of sales
// Run: node prisma/seed-inventory.js
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const items = [
  { brandName: "Samsung", model: "Galaxy A15", variant: "6/128GB", buyPrice: 17500, sellPrice: 19500, stock: 20 },
  { brandName: "Samsung", model: "Galaxy A35 5G", variant: "8/256GB", buyPrice: 36500, sellPrice: 39999, stock: 12 },
  { brandName: "Samsung", model: "Galaxy S24 FE", variant: "8/256GB", buyPrice: 68000, sellPrice: 74000, stock: 5 },
  { brandName: "Xiaomi", model: "Redmi 13C", variant: "6/128GB", buyPrice: 13200, sellPrice: 14999, stock: 30 },
  { brandName: "Xiaomi", model: "Redmi Note 13", variant: "8/256GB", buyPrice: 22500, sellPrice: 24999, stock: 18 },
  { brandName: "Xiaomi", model: "Poco X6 Pro", variant: "12/512GB", buyPrice: 34000, sellPrice: 37500, stock: 8 },
  { brandName: "Realme", model: "Note 50", variant: "4/64GB", buyPrice: 9800, sellPrice: 10999, stock: 35 },
  { brandName: "Realme", model: "12 Pro+", variant: "8/256GB", buyPrice: 38500, sellPrice: 42000, stock: 6 },
  { brandName: "Infinix", model: "Smart 8", variant: "4/64GB", buyPrice: 8900, sellPrice: 9999, stock: 40 },
  { brandName: "Infinix", model: "Note 40", variant: "8/256GB", buyPrice: 21000, sellPrice: 23499, stock: 15 },
  { brandName: "Tecno", model: "Spark 20", variant: "8/128GB", buyPrice: 14500, sellPrice: 16299, stock: 22 },
  { brandName: "Vivo", model: "Y28", variant: "6/128GB", buyPrice: 18200, sellPrice: 20499, stock: 14 },
  { brandName: "Oppo", model: "A3x", variant: "4/64GB", buyPrice: 12800, sellPrice: 14490, stock: 25 },
  { brandName: "Apple", model: "iPhone 13", variant: "128GB", buyPrice: 78000, sellPrice: 84500, stock: 4 },
  { brandName: "Apple", model: "iPhone 15", variant: "128GB", buyPrice: 104000, sellPrice: 112000, stock: 3 },
  { brandName: "Nokia", model: "105", variant: "Dual SIM", buyPrice: 1650, sellPrice: 1990, stock: 60 },
  { brandName: "Symphony", model: "Z70", variant: "4/64GB", buyPrice: 8200, sellPrice: 9290, stock: 28 },
  { brandName: "Anker", model: "PowerCore 10000", variant: "22.5W", buyPrice: 2400, sellPrice: 2950, stock: 50 },
  { brandName: "QCY", model: "T13 ANC", variant: "Black", buyPrice: 1350, sellPrice: 1890, stock: 70 },
  { brandName: "Baseus", model: "20W Charger", variant: "USB-C", buyPrice: 750, sellPrice: 1050, stock: 90 },
];

// Simple repeatable random so every run gives the same data.
let seed = 42;
const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
const randInt = (min, max) => Math.floor(rand() * (max - min + 1)) + min;

async function main() {
  const owner =
    (await prisma.user.findFirst({ where: { role: "SUPER_ADMIN" } })) ||
    (await prisma.user.findFirst({ where: { role: "ADMIN" } }));
  if (!owner) throw new Error("No ADMIN or SUPER_ADMIN user found. Create one first.");

  const now = new Date();
  let productCount = 0;
  let saleCount = 0;

  for (const item of items) {
    const exists = await prisma.inventoryProduct.findFirst({
      where: { ownerId: owner.id, brandName: item.brandName, model: item.model, variant: item.variant },
    });
    if (exists) continue;

    // Sales for the last 6 months (including this month).
    const sales = [];
    for (let m = 5; m >= 0; m--) {
      const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const times = randInt(0, 3);
      for (let i = 0; i < times; i++) {
        const qty = randInt(1, item.sellPrice > 50000 ? 1 : 3);
        const sellPrice = item.sellPrice - randInt(0, 3) * 100; // small bargain discount
        const day = randInt(1, 27);
        sales.push({
          ownerId: owner.id,
          qty,
          sellPrice,
          buyPrice: item.buyPrice,
          profit: (sellPrice - item.buyPrice) * qty,
          month: d.getMonth() + 1,
          year: d.getFullYear(),
          note: i === 0 && m === 0 ? "Walk-in customer" : null,
          createdAt: new Date(d.getFullYear(), d.getMonth(), day, randInt(10, 20), randInt(0, 59)),
        });
      }
    }

    await prisma.inventoryProduct.create({
      data: {
        ...item,
        ownerId: owner.id,
        sales: { create: sales.map(({ ownerId, ...s }) => ({ ...s, owner: { connect: { id: ownerId } } })) },
      },
    });
    productCount++;
    saleCount += sales.length;
  }

  console.log(`Owner: ${owner.email}`);
  console.log(`Seeded ${productCount} inventory products and ${saleCount} sales`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());