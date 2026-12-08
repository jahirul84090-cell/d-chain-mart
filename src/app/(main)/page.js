import Banner from "@/components/HomePage/Banner/Banner";
import CategoryCardSkeleton from "@/components/HomePage/Categories/CategorySkeleton";
import TopCategories from "@/components/HomePage/Categories/TopCategories";
import CatProduct from "@/components/HomePage/CatProduct/CatProduct";
import DealsOfDay from "@/components/HomePage/DealsOfDay/DealsOfDay";
import DealsOfDaySkeleton from "@/components/HomePage/DealsOfDay/DealsOfDaySkeleton";

import FeatureProduct from "@/components/HomePage/FeaturedProduct/FeatureProduct";
import FeatureProductSkeleton from "@/components/HomePage/FeaturedProduct/FeatureProductSkeleton";

import NewArrivals from "@/components/HomePage/NewArrivals/NewArrivals";
import NewArrivalsSkeleton from "@/components/HomePage/NewArrivals/NewArrivalsSkeleton";
import Reveal from "@/components/HomePage/Reveal";

import React, { Suspense } from "react";
import Link from "next/link";
import { toJsonLd } from "@/lib/jsonld";
import { faq } from "@/lib/policies";
import { SITE_NAME as siteName, SITE_URL as siteUrl } from "@/lib/site";


export const metadata = {
  title: {
    absolute: "D Chin Mart | Online Shopping for Mobiles & Electronics",
  },

  description:
    "Shop mobiles, laptops, electronics, accessories and more at D Chin Mart Bangladesh. Fast delivery, secure checkout, cash on delivery and EMI facilities available.",

  alternates: {
    canonical: "/",
  },

  openGraph: {
    title:
      "D Chin Mart | Online Shopping for Mobiles & Electronics",
    description:
      "Buy mobiles, laptops, electronics and accessories online in Bangladesh with COD, secure checkout and EMI facilities.",
    url: siteUrl,
    type: "website",
    images: [
      {
        url: `${siteUrl}/og-default.png`,
        width: 1200,
        height: 630,
        alt: "D Chin Mart Bangladesh Online Shopping",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    title:
      "D Chin Mart Bangladesh | Online Shopping for Mobiles, Laptops & Electronics",
    description:
      "Buy mobiles, laptops, electronics and accessories online in Bangladesh with COD and EMI facilities.",
    images: [`${siteUrl}/og-default.png`],
  },

  keywords: [
    "D Chin Mart",
    "online shopping Bangladesh",
    "mobile price in Bangladesh",
    "laptop price in Bangladesh",
    "electronics shop Bangladesh",
    "EMI shopping Bangladesh",
    "buy now pay later Bangladesh",
  ],
};

// Serve the homepage from cache and refresh it every 5 minutes.
export const revalidate = 300;

const Page = async () => {
  // The same questions and answers as the FAQ page, so the two never
  // disagree. FAQ structured data lives on /faq only.
  const homeFaq = faq.items.slice(0, 4);

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: siteUrl,
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLd(breadcrumbJsonLd) }}
      />

      {/* The page's main heading, visible to visitors and search engines. */}
      <div className="container mx-auto py-3">
        <h1 className="text-center text-sm font-semibold text-gray-800 sm:text-base">
          Online Shopping in Bangladesh — Mobiles, Laptops &amp; Electronics with COD and EMI
        </h1>
      </div>

      <Banner />

      <Reveal>
        <Suspense fallback={<CategoryCardSkeleton />}>
          <TopCategories />
        </Suspense>
      </Reveal>

      <Reveal>
        <Suspense fallback={<NewArrivalsSkeleton />}>
          <NewArrivals />
        </Suspense>
      </Reveal>

      <Reveal>
        <Suspense fallback={<FeatureProductSkeleton />}>
          <FeatureProduct />
        </Suspense>
      </Reveal>

      <Reveal>
        <Suspense fallback={<DealsOfDaySkeleton />}>
          <DealsOfDay />
        </Suspense>
      </Reveal>

      <Reveal>
        <CatProduct />
      </Reveal>

      <Reveal>
        <section className="container mx-auto py-10">
          <div className="rounded-2xl border bg-white p-6 shadow-sm">
            <h2 className="text-xl font-bold tracking-tight text-gray-900 sm:text-2xl">
              Online Shopping in Bangladesh with D Chin Mart
            </h2>

            <p className="mt-4 text-sm leading-7 text-gray-700">
              D Chin Mart is an online shopping platform in Bangladesh where
              customers can buy mobiles, laptops, electronics, accessories and
              other quality products at competitive prices. Our goal is to make
              online shopping simple, reliable and affordable for customers across
              Bangladesh.
            </p>

            <p className="mt-3 text-sm leading-7 text-gray-700">
              Customers can browse products, compare prices, check product
              details and place orders securely from D Chin Mart. We focus on
              fast order processing, secure checkout, cash on delivery support and
              EMI facilities for eligible products.
            </p>

            <p className="mt-3 text-sm leading-7 text-gray-700">
              Whether you are looking for the latest mobile phone price in
              Bangladesh, a laptop for study or office work, useful electronic
              accessories, or buy now pay later shopping options, D Chin Mart
              helps you find suitable products in one place.
            </p>
          </div>
        </section>
      </Reveal>

      <Reveal>
        <section className="container mx-auto pb-12">
          <div className="rounded-2xl border bg-gray-50 p-6">
            <h2 className="text-xl font-bold tracking-tight text-gray-900 sm:text-2xl">
              Frequently Asked Questions
            </h2>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {homeFaq.map(([question, answer]) => (
                <div key={question} className="rounded-xl bg-white p-4 shadow-sm">
                  <h3 className="font-semibold text-gray-900">{question}</h3>
                  <p className="mt-2 text-sm leading-6 text-gray-700">{answer}</p>
                </div>
              ))}
            </div>

            <p className="mt-5 text-sm">
              <Link href="/faq" className="font-semibold text-primary hover:underline">
                See all questions and answers
              </Link>
            </p>
          </div>
        </section>
      </Reveal>
    </>
  );
};

export default Page;