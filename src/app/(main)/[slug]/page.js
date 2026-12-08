// app/(main)/[slug]/page.js — product detail page, served at /{slug}

import { notFound, permanentRedirect } from "next/navigation";
import SingleProductDetail from "@/components/website/single product/SingleProduct";
import RelatedProducts from "@/components/others/RelatedProducts";
import { absoluteUrl, toJsonLd } from "@/lib/jsonld";
import { cache } from "react";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getDeliveryFees,
  getProductBySlug,
  getRelatedProducts,
  safely,
} from "@/lib/storefront";
import { resolveDeliveryFee } from "@/lib/delivery-fee";
import { ORGANIZATION_ID, RETURN_WINDOW_DAYS, SITE_NAME, SITE_URL } from "@/lib/site";
import { findSlugRedirect } from "@/lib/slug-redirect";
import { parseOptions } from "@/lib/product-options";

// ─── Constants ──────────────────────────────────────────────────────────────


// Strip HTML tags and collapse whitespace
const cleanText = (text = "") =>
  String(text)
    .replace(/<[^>]*>?/gm, "")
    .replace(/\s+/g, " ")
    .trim();

// YYYY-MM-DD for structured data, whether the value is a Date or a string.
const isoDate = (value) => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null;
};

// Truncate to maxLen chars at word boundary
const truncate = (text, maxLen = 155) => {
  if (!text || text.length <= maxLen) return text;
  return text.slice(0, maxLen).replace(/\s\S*$/, "") + "…";
};

// ─── Data Fetcher ────────────────────────────────────────────────────────────

// Reads the database directly through a cached query (no HTTP round trip
// to our own API). React's cache() shares one result between
// generateMetadata and the page within a request.
const getProductDetails = cache(async (slug) => {
  try {
    return await getProductBySlug(slug);
  } catch (err) {
    console.error("[product/slug] load error:", err);
    return null;
  }
});

// A product whose URL was changed keeps its old address alive with a
// permanent redirect, so existing links and search results are not lost.
// Anything else that is missing or hidden is a real HTTP 404.
async function redirectOrNotFound(slug) {
  const movedTo = await findSlugRedirect("product", slug);
  if (movedTo) permanentRedirect(`/${encodeURIComponent(movedTo)}`);
  notFound();
}

// ─── Metadata ────────────────────────────────────────────────────────────────

export async function generateMetadata({ params }) {
  // Next.js 15: params is a Promise
  const { slug } = await params;
  const baseUrl = SITE_URL;
  const metadataBase = new URL(baseUrl);
  const canonical = new URL(`/${encodeURIComponent(slug)}`, baseUrl);

  const product = await getProductDetails(slug);

  // ── Not found ────────────────────────────────────────────────────────────
  // Calling notFound() here (not only in the page) makes the response a real
  // HTTP 404 instead of a "soft 404" page with status 200.
  // Hidden (inactive) products are not for sale: return a real 404.
  if (!product || product.isActive === false) await redirectOrNotFound(slug);

  // ── Core fields ──────────────────────────────────────────────────────────
  // A custom SEO title/description set in the product form wins. Otherwise
  // "<Name> Price in Bangladesh" matches how shoppers in BD search.
  // Long names are used as they are so the title is not cut off in results.
  const title =
    product.metaTitle ||
    (product.name.length > 42 ? product.name : `${product.name} Price in Bangladesh`);
  const priceText = `৳${Number(product.price).toLocaleString("en-BD")}`;

  const rawDesc =
    cleanText(product.metaDescription) ||
    cleanText(product.shortdescription) ||
    `${product.name} price in Bangladesh is ${priceText}. Order online from ${SITE_NAME} with cash on delivery, EMI and ${RETURN_WINDOW_DAYS}-day return.`;
  const description = truncate(rawDesc, 155);

  const images = [
    ...new Set([product.mainImage, ...(product.images || []).map((i) => i?.url)].filter(Boolean)),
  ];

  const primaryImage = images[0] || `${baseUrl}/og-default.png`;

  // Dynamic keywords: product name + category + brand (no hardcoded values)
  const keywords = [
    ...new Set(
      [
        product.name,
        product.category?.name,
        product.brand,
        "online shopping Bangladesh",
        "buy online BD",
      ].filter(Boolean)
    ),
  ];

  const isIndexable = true;

  return {
    metadataBase,

    // ── Title ──────────────────────────────────────────────────────────────
    // Correct form: plain string. The layout's title.template handles " | D Chin Mart"
    title,
    description,
    keywords,

    alternates: {
      canonical: canonical.toString(),
    },

    robots: {
      index: isIndexable,
      follow: true,
      googleBot: {
        index: isIndexable,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },

    // ── Open Graph ─────────────────────────────────────────────────────────
    // og:type "product" is rendered by the page together with the price tags.
    openGraph: {
      url: canonical.toString(),
      siteName: SITE_NAME,
      locale: "en_BD",
      title: `${title} | ${SITE_NAME}`,
      description,
      images: images.slice(0, 4).map((url) => ({ url, alt: product.name })),
    },


    // ── Twitter ────────────────────────────────────────────────────────────
    twitter: {
      card: "summary_large_image",
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [primaryImage],
    },
  };
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default async function ProductPage({ params }) {
  // Next.js 15: params is a Promise
  const { slug } = await params;

  const product = await getProductDetails(slug);
  if (!product || product.isActive === false) await redirectOrNotFound(slug);

  // Count the view after the response is sent (never slows the page down).
  after(() =>
    prisma.product
      .update({ where: { id: product.id }, data: { views: { increment: 1 } } })
      .catch(() => {})
  );

  const baseUrl = SITE_URL;
  const productUrl = `${baseUrl}/${encodeURIComponent(product.slug)}`;

  const images = [
    ...new Set([product.mainImage, ...(product.images || []).map((i) => i?.url)].filter(Boolean)),
  ];

  const inStock = (product.stockAmount ?? 0) > 0;
  const colors = parseOptions(product.availableColors);
  const sizes = parseOptions(product.availableSizes);
  const onSale = Number(product.oldPrice) > Number(product.price);

  // Price valid for 30 days from render time
  const priceValidUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];

  const [relatedProducts, deliveryFees] = await Promise.all([
    safely(getRelatedProducts(product.id), []),
    safely(getDeliveryFees(), []),
  ]);

  // Country-wide Bangladesh fee (or the site default) for shipping details.
  const shippingFee = resolveDeliveryFee(deliveryFees, {
    country: "Bangladesh",
    city: "",
  });

  const approvedReviews = (product.reviews || []).filter(
    (r) => r && Number(r.rating) >= 1
  );

  // ── Product JSON-LD ───────────────────────────────────────────────────────
  // Follows Google's Product / merchant listing guidelines.
  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${productUrl}#product`,
    name: product.name,
    description:
      truncate(cleanText(product.shortdescription || product.description), 5000) ||
      product.name,
    category: product.category?.name || undefined,
    image: images.map(absoluteUrl),
    sku: product.sku || String(product.id),
    productID: String(product.id),
    url: productUrl,
    // Brand and barcode are only output when they were entered for the
    // product; naming the store as the brand would be misleading.
    ...(product.brand ? { brand: { "@type": "Brand", name: product.brand } } : {}),
    ...(product.gtin ? { gtin: product.gtin } : {}),
    // One listing covers every colour/size at one price, so a colour or size
    // is only stated when the product has exactly one.
    ...(colors.length === 1 ? { color: colors[0] } : {}),
    ...(sizes.length === 1 ? { size: sizes[0] } : {}),

    offers: {
      "@type": "Offer",
      "@id": `${productUrl}#offer`,
      url: productUrl,
      priceCurrency: "BDT",
      price: Number(product.price),
      priceValidUntil,
      availability: inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@type": "Organization", "@id": ORGANIZATION_ID, name: SITE_NAME, url: baseUrl },
      // Show the original price when the product is on sale.
      ...(onSale
        ? {
            priceSpecification: {
              "@type": "UnitPriceSpecification",
              priceType: "https://schema.org/StrikethroughPrice",
              price: Number(product.oldPrice),
              priceCurrency: "BDT",
            },
          }
        : {}),
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingRate: {
          "@type": "MonetaryAmount",
          value: shippingFee,
          currency: "BDT",
        },
        shippingDestination: {
          "@type": "DefinedRegion",
          addressCountry: "BD",
        },
        deliveryTime: {
          "@type": "ShippingDeliveryTime",
          handlingTime: { "@type": "QuantitativeValue", minValue: 0, maxValue: 1, unitCode: "DAY" },
          transitTime: { "@type": "QuantitativeValue", minValue: 2, maxValue: 5, unitCode: "DAY" },
        },
      },
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "BD",
        returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
        merchantReturnDays: RETURN_WINDOW_DAYS,
        returnMethod: "https://schema.org/ReturnByMail",
        // Faulty or wrong items are returned at the store's cost (see /return-policy).
        returnFees: "https://schema.org/FreeReturn",
      },
    },

    // Rating and reviews only when real, approved reviews exist.
    ...(approvedReviews.length > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(
              Math.min(5, Math.max(1, Number(product.averageRating) || 0)).toFixed(1)
            ),
            reviewCount: approvedReviews.length,
            bestRating: 5,
            worstRating: 1,
          },
          review: approvedReviews.slice(0, 5).map((r) => ({
            "@type": "Review",
            reviewRating: {
              "@type": "Rating",
              ratingValue: Number(r.rating),
              bestRating: 5,
              worstRating: 1,
            },
            author: { "@type": "Person", name: r.user?.name || "Verified buyer" },
            ...(isoDate(r.createdAt) ? { datePublished: isoDate(r.createdAt) } : {}),
            ...(r.content ? { reviewBody: truncate(cleanText(r.content), 500) } : {}),
          })),
        }
      : {}),
  };

  // ── Breadcrumb JSON-LD ────────────────────────────────────────────────────
  // Same trail as the breadcrumb shown on the page:
  // Home › Category › Product (or Home › Shop › Product without a category).
  const categorySlug = product.category?.slug;
  const middleCrumb = categorySlug
    ? { name: product.category.name, item: `${baseUrl}/category/${encodeURIComponent(categorySlug)}` }
    : { name: "Shop", item: `${baseUrl}/allproducts` };

  const breadcrumbItems = [
    { position: 1, name: "Home", item: baseUrl },
    { position: 2, ...middleCrumb },
    { position: 3, name: product.name, item: productUrl },
  ];

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbItems.map((crumb) => ({
      "@type": "ListItem",
      position: crumb.position,
      name: crumb.name,
      item: crumb.item,
    })),
  };

  return (
    <>
      {/* Open Graph product tags (Facebook, WhatsApp, Pinterest). They need
          the `property` attribute, so they are rendered here; React places
          them in <head>. */}
      <meta property="og:type" content="product" />
      {onSale ? (
        <>
          <meta property="product:price:amount" content={String(product.oldPrice)} />
          <meta property="product:price:currency" content="BDT" />
          <meta property="product:sale_price:amount" content={String(product.price)} />
          <meta property="product:sale_price:currency" content="BDT" />
        </>
      ) : (
        <>
          <meta property="product:price:amount" content={String(product.price)} />
          <meta property="product:price:currency" content="BDT" />
        </>
      )}
      {product.brand && <meta property="product:brand" content={product.brand} />}
      <meta property="product:availability" content={inStock ? "in stock" : "out of stock"} />
      <meta property="product:condition" content="new" />
      <meta property="product:retailer_item_id" content={String(product.id)} />
      {product.category?.name && (
        <meta property="product:category" content={product.category.name} />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLd(productJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLd(breadcrumbJsonLd) }}
      />
      <SingleProductDetail productData={product} />
      <RelatedProducts productId={product.id} initialProducts={relatedProducts} />
    </>
  );
}