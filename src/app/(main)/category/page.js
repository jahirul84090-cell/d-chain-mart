import Link from "next/link";
import Image from "next/image";
import { prisma } from "@/lib/prisma";
import { ChevronRight } from "lucide-react";
import { toJsonLd } from "@/lib/jsonld";
import { SITE_NAME as siteName, SITE_URL as siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";


export const metadata = {
  metadataBase: new URL(siteUrl),

  title: "Shop by Category",

  description:
    "Browse product categories at D Chin Mart Bangladesh. Shop mobiles, laptops, electronics, accessories and more with COD and EMI facilities.",

  keywords: [
    "D Chin Mart categories",
    "shop by category Bangladesh",
    "mobile category Bangladesh",
    "laptop category Bangladesh",
    "electronics category Bangladesh",
    "online shopping Bangladesh",
    "EMI shopping Bangladesh",
  ],

  alternates: {
    canonical: "/category",
  },

  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },

  openGraph: {
    type: "website",
    locale: "en_BD",
    url: `${siteUrl}/category`,
    siteName,
    title: `Shop by Category | ${siteName} Bangladesh`,
    description:
      "Explore all product categories at D Chin Mart Bangladesh including mobiles, laptops, electronics and accessories.",
    images: [
      {
        url: `${siteUrl}/og-default.png`,
        width: 1200,
        height: 630,
        alt: `${siteName} Product Categories`,
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    title: `Shop by Category | ${siteName} Bangladesh`,
    description:
      "Browse product categories at D Chin Mart Bangladesh with COD and EMI facilities.",
    images: [`${siteUrl}/og-default.png`],
  },
};

const getCategories = async () => {
  return await prisma.category.findMany({
    where: {
      products: {
        some: {
          isActive: true,
        },
      },
    },
    include: {
      // Only products customers can actually see are counted.
      _count: {
        select: {
          products: { where: { isActive: true } },
        },
      },
    },
    orderBy: {
      name: "asc",
    },
  });
};

export default async function CategoryPage() {
  const categories = await getCategories();

  const pageUrl = `${siteUrl}/category`;

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "@id": `${pageUrl}#breadcrumb`,
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: siteUrl,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Categories",
        item: pageUrl,
      },
    ],
  };

  const collectionJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${pageUrl}#collectionpage`,
    name: `Shop by Category | ${siteName}`,
    url: pageUrl,
    description:
      "Browse product categories at D Chin Mart Bangladesh including mobiles, laptops, electronics and accessories.",
    inLanguage: "en-BD",
    isPartOf: {
      "@type": "WebSite",
      name: siteName,
      url: siteUrl,
    },
  };

  const itemListJsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "@id": `${pageUrl}#itemlist`,
    name: `${siteName} Product Categories`,
    url: pageUrl,
    numberOfItems: categories.length,
    itemListElement: categories.map((category, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: category.name,
      url: `${siteUrl}/category/${category.slug}`,
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: toJsonLd(breadcrumbJsonLd),
        }}
      />

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: toJsonLd(collectionJsonLd),
        }}
      />

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: toJsonLd(itemListJsonLd),
        }}
      />

      <section className="bg-background">
        {/* A real trail, matching the product and category pages and the
            BreadcrumbList this page already sends to search engines. */}
        <div className="border-b border-border">
          <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
            <nav aria-label="Breadcrumb">
              <ol className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap text-xs text-muted-foreground">
                <li><Link href="/" className="transition-colors hover:text-primary">Home</Link></li>
                <li aria-hidden="true"><ChevronRight className="size-3 shrink-0" /></li>
                <li aria-current="page" className="font-medium text-foreground">Categories</li>
              </ol>
            </nav>
          </div>
        </div>

        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <h1 className="text-2xl font-medium tracking-[-0.01em] sm:text-[28px]">
            Browse by category
          </h1>

          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Mobiles, laptops, watches and accessories at {siteName}, with secure
            checkout, cash on delivery and EMI
          </p>

          {categories.length === 0 ? (
            <div className="mt-6 rounded-xl border border-border p-10 text-center">
              <p className="text-base font-medium">No categories yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                No active product categories are available right now
              </p>
            </div>
          ) : (
            /* The product photo is the one rich thing on this page, so it
               leads the card; the count is the only figure under it. */
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {categories.map((category) => (
                <li key={category.id}>
                  <Link
                    href={`/category/${category.slug}`}
                    className="group block overflow-hidden rounded-xl border border-border transition-colors hover:border-foreground/20"
                  >
                    <div className="relative aspect-[4/3] bg-muted">
                      {category.imageUrl && (
                        <Image
                          src={category.imageUrl}
                          alt=""
                          fill
                          className="object-contain p-6"
                          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                        />
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-4 border-t border-border px-4 py-3">
                      <span className="min-w-0 truncate text-[15px] font-medium transition-colors group-hover:text-primary">
                        {category.name}
                      </span>

                      <span className="shrink-0 text-[13px] tabular-nums text-muted-foreground">
                        {category._count.products}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <section className="mt-10 rounded-xl border border-border p-5 sm:p-6">
            <h2 className="text-base font-medium">
              Shop online by category in Bangladesh
            </h2>

            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
              D Chin Mart helps customers in Bangladesh browse products by
              category, compare available items and order online easily. You can
              explore mobiles, laptops, electronics, accessories and more from
              one place with secure checkout, cash on delivery and EMI support
              for eligible products.
            </p>
          </section>
        </div>
      </section>
    </>
  );
}