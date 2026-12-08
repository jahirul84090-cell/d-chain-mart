import MergedProductCard from "@/components/productCard/MargedProductCard";
import { PRODUCT_GRID } from "@/components/productCard/ProductCardSkeleton";
import Link from "next/link";
import Image from "next/image";
import { notFound, permanentRedirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import {
  ArrowRight,
  BadgeCheck,
  CreditCard,
  PackageSearch,
  ShoppingBag,
  Star,
  Truck,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { productListJsonLd, toJsonLd } from "@/lib/jsonld";
import { SITE_NAME as siteName, SITE_URL as siteUrl } from "@/lib/site";
import { findSlugRedirect } from "@/lib/slug-redirect";

// Rendered per request: the page depends on ?page= and on live stock.
export const dynamic = "force-dynamic";

const PRODUCTS_PER_PAGE = 24;


const formatPrice = (price) => {
  const value = Number(price);
  if (!Number.isFinite(value)) return "0";
  return value.toLocaleString("en-BD");
};

const makeAbsoluteUrl = (url) => {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("/")) return `${siteUrl}${url}`;
  return `${siteUrl}/${url}`;
};

// Main image first; relative paths stay relative for <Image>.
const getProductImage = (product) =>
  product?.mainImage || product?.images?.[0]?.url || "/placeholder.png";

// A renamed category keeps its old URL alive with a permanent redirect;
// anything else that is missing is a real HTTP 404.
async function redirectOrNotFound(slug, page) {
  const movedTo = await findSlugRedirect("category", slug);
  if (movedTo) {
    permanentRedirect(`/category/${encodeURIComponent(movedTo)}${page > 1 ? `?page=${page}` : ""}`);
  }
  notFound();
}

// Page number from the query string: whole numbers from 1 only.
const readPage = (value) => {
  const page = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
};

const getCategory = async (slug, page) => {
  const skip = (page - 1) * PRODUCTS_PER_PAGE;

  const category = await prisma.category.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      imageUrl: true,
    },
  });

  if (!category) return null;

  const [products, totalProducts] = await Promise.all([
    prisma.product.findMany({
      where: {
        categoryId: category.id,
        isActive: true,
      },
      include: {
        category: true,
        images: true,
      },
      orderBy: {
        createdAt: "desc",
      },
      skip,
      take: PRODUCTS_PER_PAGE,
    }),

    prisma.product.count({
      where: {
        categoryId: category.id,
        isActive: true,
      },
    }),
  ]);

  return {
    ...category,
    products,
    totalProducts,
    totalPages: Math.max(1, Math.ceil(totalProducts / PRODUCTS_PER_PAGE)),
    currentPage: page,
  };
};

export async function generateMetadata({ params, searchParams }) {
  const { slug } = await params;
  const query = await searchParams;

  const page = readPage(query?.page);

  const category = await prisma.category.findUnique({
    where: { slug },
    select: {
      name: true,
      slug: true,
      imageUrl: true,
      // Only products customers can actually see are counted.
      _count: { select: { products: { where: { isActive: true } } } },
      products: {
        where: { isActive: true },
        select: { name: true, price: true },
        orderBy: { createdAt: "desc" },
        take: 3,
      },
    },
  });

  // Makes the response a real 404 (or a redirect) instead of a "soft 404".
  if (!category) await redirectOrNotFound(slug, page);

  const productCount = category._count.products;
  const totalPages = Math.max(1, Math.ceil(productCount / PRODUCTS_PER_PAGE));
  if (page > totalPages) notFound();

  const title =
    page > 1
      ? `${category.name} Price in Bangladesh - Page ${page}`
      : `${category.name} Price in Bangladesh`;

  // A description written from this category's own products, so every
  // category page has different text in search results.
  const examples = category.products.map((p) => p.name).slice(0, 2).join(", ");
  const lowest = category.products.length
    ? Math.min(...category.products.map((p) => Number(p.price)).filter(Number.isFinite))
    : null;
  const description =
    productCount > 0
      ? `Shop ${productCount} ${category.name} product${productCount === 1 ? "" : "s"} at ${siteName}${
          examples ? `, including ${examples}` : ""
        }. ${
          Number.isFinite(lowest) ? `Prices from ৳${lowest.toLocaleString("en-BD")}. ` : ""
        }Cash on delivery and EMI across Bangladesh.`.slice(0, 300)
      : `${category.name} at ${siteName} Bangladesh. New products are added regularly; cash on delivery and EMI available.`;

  // A category with nothing to buy should not appear in search results.
  const indexable = productCount > 0;

  const canonical =
    page > 1
      ? `/category/${category.slug}?page=${page}`
      : `/category/${category.slug}`;

  const ogImage = makeAbsoluteUrl(category.imageUrl) || `${siteUrl}/og-default.png`;

  return {
    metadataBase: new URL(siteUrl),

    title,

    description,

    keywords: [
      category.name,
      `${category.name} price in Bangladesh`,
      `${category.name} online shopping Bangladesh`,
      `buy ${category.name} online`,
      `${category.name} cash on delivery Bangladesh`,
      `${category.name} EMI Bangladesh`,
      siteName,
    ],

    alternates: {
      canonical,
    },

    robots: {
      index: indexable,
      follow: true,
      googleBot: {
        index: indexable,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },

    openGraph: {
      type: "website",
      locale: "en_BD",
      url: `${siteUrl}${canonical}`,
      siteName,
      title,
      description,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: `${category.name} Price in Bangladesh`,
        },
      ],
    },

    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  };
}

export default async function CategoryProductsPage({ params, searchParams }) {
  const { slug } = await params;
  const query = await searchParams;

  const page = readPage(query?.page);

  const category = await getCategory(slug, page);

  if (!category) {
    await redirectOrNotFound(slug, page);
  }

  // Pages past the end (for any category, empty or not) do not exist.
  if (page > category.totalPages) {
    notFound();
  }

  const pageUrl =
    page > 1
      ? `${siteUrl}/category/${category.slug}?page=${page}`
      : `${siteUrl}/category/${category.slug}`;

  const getPageHref = (pageNumber) =>
    pageNumber <= 1
      ? `/category/${category.slug}`
      : `/category/${category.slug}?page=${pageNumber}`;

  const visiblePages = Array.from(
    { length: category.totalPages },
    (_, index) => index + 1
  ).filter(
    (pageNumber) =>
      pageNumber === 1 ||
      pageNumber === category.totalPages ||
      Math.abs(pageNumber - page) <= 1
  );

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
        item: `${siteUrl}/category`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: category.name,
        item: `${siteUrl}/category/${category.slug}`,
      },
    ],
  };

  const collectionJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${pageUrl}#collectionpage`,
    name:
      page > 1
        ? `${category.name} Price in Bangladesh - Page ${page}`
        : `${category.name} Price in Bangladesh`,
    url: pageUrl,
    description: `Shop ${category.name} products online at ${siteName} Bangladesh.`,
    inLanguage: "en-BD",
    isPartOf: {
      "@type": "WebSite",
      name: siteName,
      url: siteUrl,
    },
  };

  const itemListJsonLd = productListJsonLd({
    products: category.products,
    pageUrl,
    name: `${category.name} Products`,
    offset: (page - 1) * PRODUCTS_PER_PAGE,
  });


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

      {itemListJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: toJsonLd(itemListJsonLd) }}
        />
      )}

      <section className="bg-background">
        {/* A real trail, matching the product page and the BreadcrumbList this
            page already sends to search engines. */}
        <div className="border-b border-border">
          <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
            <nav aria-label="Breadcrumb">
              <ol className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap text-xs text-muted-foreground">
                <li><Link href="/" className="transition-colors hover:text-primary">Home</Link></li>
                <li aria-hidden="true"><ChevronRight className="size-3 shrink-0" /></li>
                <li><Link href="/category" className="transition-colors hover:text-primary">Categories</Link></li>
                <li aria-hidden="true"><ChevronRight className="size-3 shrink-0" /></li>
                <li aria-current="page" className="truncate font-medium text-foreground">
                  {category.name}
                </li>
              </ol>
            </nav>
          </div>
        </div>

        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <h1 className="text-2xl font-medium tracking-[-0.01em] sm:text-[28px]">
            {category.name} price in Bangladesh
          </h1>

          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Shop {category.name} online at {siteName} Bangladesh with secure
            checkout, cash on delivery and EMI
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-muted-foreground">
            <span className="flex items-center gap-2 tabular-nums">
              <BadgeCheck className="size-4 shrink-0" aria-hidden="true" />
              {category.totalProducts} products
            </span>
            <span className="flex items-center gap-2">
              <Truck className="size-4 shrink-0" aria-hidden="true" />
              Delivery across Bangladesh
            </span>
            <span className="flex items-center gap-2">
              <CreditCard className="size-4 shrink-0" aria-hidden="true" />
              EMI on eligible products
            </span>
          </div>

          {category.products.length === 0 ? (
            <div className="mt-6 rounded-xl border border-border p-10 text-center">
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <PackageSearch className="h-10 w-10" />
              </div>

              <h2 className="mt-4 text-base font-medium">
                No Products Found
              </h2>

              <p className="mt-1 text-sm text-muted-foreground">
                No active products are available in this category right now.
              </p>

              <Link
                href="/allproducts"
                className="mt-6 inline-flex h-11 items-center rounded-md bg-primary px-6 text-[15px] font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                Browse All Products
              </Link>
            </div>
          ) : (
            <>
              <div className="mt-6 flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[13px] tabular-nums text-muted-foreground">
                  Showing{" "}
                  <span className="tabular-nums text-foreground">
                    {(page - 1) * PRODUCTS_PER_PAGE + 1}-
                    {Math.min(page * PRODUCTS_PER_PAGE, category.totalProducts)}
                  </span>{" "}
                  of{" "}
                  <span className="tabular-nums text-foreground">
                    {category.totalProducts}
                  </span>{" "}
                  products
                </p>

                <p className="text-[13px] tabular-nums text-muted-foreground">
                  Page {page} of {category.totalPages}
                </p>
              </div>

              <div className={`mt-6 ${PRODUCT_GRID}`}>
                {category.products.map((product) => (
                  <MergedProductCard
                    key={product.id}
                    tags={product.isNewArrival ? "New" : undefined}
                    // Only what the card needs is sent to the browser.
                    product={{
                      id: product.id,
                      slug: product.slug,
                      name: product.name,
                      mainImage: getProductImage(product),
                      price: product.price,
                      oldPrice: product.oldPrice,
                      discount: product.discount,
                      stockAmount: product.stockAmount,
                      availableColors: product.availableColors,
                      availableSizes: product.availableSizes,
                    }}
                  />
                ))}
              </div>

              {category.totalPages > 1 && (
                <nav
                  className="mt-10 flex flex-wrap items-center justify-center gap-2"
                  aria-label="Category pagination"
                >
                  {page > 1 && (
                    <Link
                      href={getPageHref(page - 1)}
                      className="inline-flex h-10 items-center gap-2 rounded-md border border-border px-4 text-sm font-medium transition-colors hover:bg-muted"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous
                    </Link>
                  )}

                  {visiblePages.map((pageNumber, index) => {
                    const previousPage = visiblePages[index - 1];

                    return (
                      <div key={pageNumber} className="flex items-center gap-2">
                        {previousPage && pageNumber - previousPage > 1 && (
                          <span className="px-2 text-sm text-muted-foreground">
                            {"…"}
                          </span>
                        )}

                        <Link
                          href={getPageHref(pageNumber)}
                          className={
                            pageNumber === page
                              ? "inline-flex h-10 min-w-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium tabular-nums text-primary-foreground"
                              : "inline-flex h-10 min-w-10 items-center justify-center rounded-md border border-border px-4 text-sm font-medium tabular-nums transition-colors hover:bg-muted"
                          }
                        >
                          {pageNumber}
                        </Link>
                      </div>
                    );
                  })}

                  {page < category.totalPages && (
                    <Link
                      href={getPageHref(page + 1)}
                      className="inline-flex h-10 items-center gap-2 rounded-md border border-border px-4 text-sm font-medium transition-colors hover:bg-muted"
                    >
                      Next
                      <ChevronRight className="size-4" />
                    </Link>
                  )}
                </nav>
              )}
            </>
          )}

          <section className="mt-10 rounded-xl border border-border p-5 sm:p-6">
            <h2 className="text-base font-medium">
              Buy {category.name} Online in Bangladesh
            </h2>

            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
              D Chin Mart offers {category.name} products for customers in
              Bangladesh. You can browse latest products, compare prices, check
              product details and order online with secure checkout, cash on
              delivery and EMI support for eligible products.
            </p>

            <div className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-3">
              <div>
                <h3 className="text-[13px] font-medium">Latest Products</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  Browse updated {category.name} products and compare options.
                </p>
              </div>

              <div>
                <h3 className="text-[13px] font-medium">Secure Checkout</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  Order online with a simple and secure checkout process.
                </p>
              </div>

              <div>
                <h3 className="text-[13px] font-medium">EMI Support</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  Eligible products may support installment or EMI facilities.
                </p>
              </div>
            </div>
          </section>
        </div>
      </section>
    </>
  );
}