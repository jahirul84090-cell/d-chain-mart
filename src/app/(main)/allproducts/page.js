// app/(main)/allproducts/page.js
//
// The shop listing. It is rendered on the server for whatever page and
// filters are in the URL, so every page of results (not only the first) is in
// the HTML that visitors and search engines receive.

import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import AllProducts from "@/components/website/All Products/AllProducts";
import { productListJsonLd, toJsonLd } from "@/lib/jsonld";
import { searchProducts } from "@/lib/product-search";
import {
  SHOP_PAGE_SIZE,
  hasShopFilters,
  readShopParams,
  shopFilters,
  shopParamsKey,
} from "@/lib/shop-params";
import { SITE_NAME, SITE_URL } from "@/lib/site";

const CANONICAL_PATH = "/allproducts";
const PAGE_URL = `${SITE_URL}${CANONICAL_PATH}`;

const DESCRIPTION = `Browse all products at ${SITE_NAME}. Discover new arrivals, best deals, and trending items with cash on delivery, EMI and fast delivery across Bangladesh.`;

const pagePath = (page) => (page > 1 ? `${CANONICAL_PATH}?page=${page}` : CANONICAL_PATH);

// One query per request, shared by generateMetadata and the page itself.
// React.cache matches on the argument, so the filters are passed as a string.
const loadShopCached = React.cache(async (serialized) => {
  try {
    return await searchProducts(shopFilters(JSON.parse(serialized)));
  } catch (error) {
    console.error("allproducts: failed to load products", error);
    return null;
  }
});
const loadShop = (params) => loadShopCached(JSON.stringify(params));

// ─── Metadata ────────────────────────────────────────────────────────────────

export async function generateMetadata({ searchParams }) {
  const params = readShopParams(await searchParams);
  const filtered = hasShopFilters(params);
  const data = await loadShop(params);
  const totalPages = Math.max(1, data?.totalPages || 1);
  const { page } = params;

  const title = page > 1 ? `Shop All Products – Page ${page}` : "Shop All Products";
  const description = page > 1 ? `Page ${page} of ${totalPages}. ${DESCRIPTION}` : DESCRIPTION;

  // Each page of the full catalogue is its own indexable page. Search, filter
  // and sort views show the same products in endless combinations, so they
  // are kept out of the index and point at the main listing instead.
  const indexable = !filtered && page <= totalPages && (data?.total ?? 1) > 0;
  const canonical = filtered ? CANONICAL_PATH : pagePath(page);

  return {
    title,
    description,
    alternates: { canonical },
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
      url: `${SITE_URL}${canonical}`,
      siteName: SITE_NAME,
      locale: "en_BD",
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [
        {
          url: `${SITE_URL}/og-default.png`,
          width: 1200,
          height: 630,
          alt: `Shop All Products — ${SITE_NAME}`,
          type: "image/png",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [`${SITE_URL}/og-default.png`],
    },
  };
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default async function AllProductsPage({ searchParams }) {
  const params = readShopParams(await searchParams);
  const filtered = hasShopFilters(params);
  const key = shopParamsKey(params);
  const data = await loadShop(params);

  // A page number past the end of the catalogue does not exist.
  if (data && !filtered && params.page > Math.max(1, data.totalPages)) notFound();

  const products = data?.products || [];
  const pageUrl = `${SITE_URL}${pagePath(params.page)}`;

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "@id": `${PAGE_URL}#breadcrumb`,
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "All Products", item: PAGE_URL },
    ],
  };

  const collectionJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": pageUrl,
    name: `Shop All Products — ${SITE_NAME}`,
    description: DESCRIPTION,
    url: pageUrl,
    inLanguage: "en-BD",
    isPartOf: { "@type": "WebSite", "@id": `${SITE_URL}#website`, name: SITE_NAME, url: SITE_URL },
    breadcrumb: { "@id": `${PAGE_URL}#breadcrumb` },
  };

  // Summary list: each entry links to the product page, which carries the
  // full Product data. Only output for the plain catalogue pages.
  const itemListJsonLd = filtered
    ? null
    : productListJsonLd({
        products,
        pageUrl,
        name: `All Products — ${SITE_NAME}`,
        offset: (params.page - 1) * SHOP_PAGE_SIZE,
      });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLd(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLd(collectionJsonLd) }}
      />
      {itemListJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: toJsonLd(itemListJsonLd) }}
        />
      )}

      {/* AllProducts reads the URL in the browser, which needs a Suspense
          boundary. If the server query failed it loads the products itself. */}
      <Suspense fallback={<div className="min-h-screen bg-background" aria-busy="true" />}>
        <AllProducts initialData={data} initialKey={data ? key : null} />
      </Suspense>
    </>
  );
}
