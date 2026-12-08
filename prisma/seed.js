// prisma/seed.js — 20 dummy products with real product photos (from dummyjson.com)
// Run: node prisma/seed.js   (Node 18+)
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const USD_TO_BDT = 120;

// dummyjson category -> your category. 4 products from each = 20.
const sources = [
  { api: "smartphones", name: "Smartphones", slug: "smartphones" },
  { api: "laptops", name: "Laptops", slug: "laptops" },
  { api: "tablets", name: "Tablets", slug: "tablets" },
  { api: "mobile-accessories", name: "Accessories", slug: "accessories" },
  { api: "mens-watches", name: "Watches", slug: "watches" },
];
const PER_CATEGORY = 4;

const slugify = (s) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

const round = (n) => Math.round(n / 10) * 10;

async function removeOldPlaceholderProducts() {
  const old = await prisma.product.findMany({
    where: { mainImage: { contains: "placehold.co" } },
    select: { id: true },
  });
  const ids = old.map((p) => p.id);
  if (!ids.length) return;
  await prisma.productImage.deleteMany({ where: { productId: { in: ids } } });
  await prisma.stockLedger.deleteMany({ where: { productId: { in: ids } } });
  await prisma.cartItem.deleteMany({ where: { productId: { in: ids } } });
  try {
    await prisma.product.deleteMany({ where: { id: { in: ids } } });
    console.log(`Removed ${ids.length} old placeholder products`);
  } catch {
    console.log("Some old placeholder products are used in orders/reviews/loans; left them.");
  }
}

async function main() {
  await removeOldPlaceholderProducts();

  let count = 0;
  for (const src of sources) {
    const res = await fetch(
      `https://dummyjson.com/products/category/${src.api}?limit=${PER_CATEGORY}`
    );
    if (!res.ok) throw new Error(`dummyjson ${src.api}: ${res.status}`);
    const { products } = await res.json();

    const category = await prisma.category.upsert({
      where: { slug: src.slug },
      update: { imageUrl: products[0]?.thumbnail },
      create: { name: src.name, slug: src.slug, imageUrl: products[0]?.thumbnail },
    });

    for (const p of products) {
      const slug = slugify(p.title);
      if (await prisma.product.findUnique({ where: { slug } })) continue;

      const price = round(p.price * USD_TO_BDT);
      const discount = Math.round(p.discountPercentage || 0);
      const oldPrice = discount > 0 ? round(price / (1 - discount / 100)) : 0;
      const stock = p.stock || 20;

      await prisma.product.create({
        data: {
          name: p.title,
          slug,
          shortdescription: p.description,
          description: `<p>${p.description}</p><p>100% original product with official warranty from D Chin Mart.</p>`,
          price,
          oldPrice,
          discount,
          buyingPrice: round(price * 0.85),
          stockAmount: stock,
          brand: p.brand ? String(p.brand).slice(0, 80) : null,
          sku: p.sku ? String(p.sku).slice(0, 64) : null,
          metaTitle: `${p.title} Price in Bangladesh`.slice(0, 70),
          metaDescription: `Buy ${p.title} at the best price in Bangladesh from D Chin Mart. ${p.description}`.slice(0, 170),
          isFeatured: count % 3 === 0,
          isPopular: count % 3 === 1,
          isNewArrival: count % 3 === 2,
          isSlider: count < 4,
          categoryId: category.id,
          mainImage: p.thumbnail,
          images: { create: (p.images || []).map((url) => ({ url })) },
          stockLedgers: { create: { type: "STOCK_IN", quantity: stock, note: "Seed stock" } },
        },
      });
      count++;
    }
  }

  console.log(`Seeded ${count} products with real images`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());