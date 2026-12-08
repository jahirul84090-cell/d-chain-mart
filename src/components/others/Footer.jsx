import React from "react";
import Link from "next/link";
import {
  Mail,
  Phone,
  MapPin,
  Facebook,
  Instagram,
  Youtube,
  ShieldCheck,
  Truck,
  RotateCcw,
  CreditCard,
  BadgeCheck,
  MessageCircle,
} from "lucide-react";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { toJsonLd } from "@/lib/jsonld";

import {
  BUSINESS_ADDRESS_LINE,
  ORGANIZATION_ID,
  POSTAL_ADDRESS_JSONLD,
  SITE_NAME as siteName,
  SITE_URL as siteUrl,
  SOCIAL_LINKS,
  SOCIAL_URLS,
  SUPPORT_EMAIL as supportEmail,
  SUPPORT_PHONE,
  SUPPORT_PHONE_DISPLAY as phoneNumber,
  SUPPORT_WHATSAPP,
} from "@/lib/site";

const phoneHref = `tel:${SUPPORT_PHONE}`;
const whatsappHref = `https://wa.me/${SUPPORT_WHATSAPP}`;

// Only profiles that are actually set are shown.
const socialLinks = [
  { label: "Facebook", href: SOCIAL_LINKS.facebook, icon: Facebook },
  { label: "Instagram", href: SOCIAL_LINKS.instagram, icon: Instagram },
  { label: "YouTube", href: SOCIAL_LINKS.youtube, icon: Youtube },
].filter((item) => item.href);

// Cached: the footer is on every page, so it must not query the database on
// every request. Refreshed when categories or products change.
const loadFooterCategories = unstable_cache(
  async () =>
    prisma.category.findMany({
      where: { products: { some: { isActive: true } } },
      select: {
        id: true,
        name: true,
        slug: true,
        _count: { select: { products: { where: { isActive: true } } } },
      },
      orderBy: { name: "asc" },
      take: 8,
    }),
  ["footer-categories"],
  { revalidate: 300, tags: ["categories", "products"] }
);

const getCategories = async () => {
  try {
    return await loadFooterCategories();
  } catch (error) {
    console.error("Footer category fetch error:", error);
    return [];
  }
};

const Footer = async () => {
  const year = new Date().getFullYear();
  const categories = await getCategories();

  const shopLinks = [
    { label: "All products", href: "/allproducts" },
    ...categories.map((category) => ({
      label: category.name,
      href: `/category/${category.slug}`,
      count: category._count.products,
    })),
    { label: "New arrivals", href: "/allproducts?sort=newest" },
    { label: "Best deals", href: "/allproducts?sort=deals" },
  ];

  const customerLinks = [
    { label: "Contact us", href: "/contact" },
    { label: "FAQ", href: "/faq" },
    { label: "Track order", href: "/track-order" },
    { label: "Shipping policy", href: "/shipping-policy" },
    { label: "Return policy", href: "/return-policy" },
    { label: "Privacy policy", href: "/privacy-policy" },
    { label: "Terms and conditions", href: "/terms-and-conditions" },
    { label: "EMI policy", href: "/emi-policy" },
  ];

  const companyLinks = [
    { label: "About us", href: "/about" },
    { label: "Buy with EMI", href: "/emi-policy" },
    { label: "My orders", href: "/orders" },
    { label: "My account", href: "/profile" },
  ];

  const trustItems = [
    { title: "Secure checkout", subtitle: "Safe payment", icon: ShieldCheck },
    { title: "Cash on delivery", subtitle: "Selected areas", icon: BadgeCheck },
    { title: "Nationwide delivery", subtitle: "Across Bangladesh", icon: Truck },
    { title: "Easy return", subtitle: "Simple return policy", icon: RotateCcw },
    { title: "EMI available", subtitle: "Buy now, pay later", icon: CreditCard },
  ];

  const organizationJsonLd = {
    "@context": "https://schema.org",
    "@type": "OnlineStore",
    "@id": ORGANIZATION_ID,
    name: siteName,
    url: siteUrl,
    logo: `${siteUrl}/logo.png`,
    image: `${siteUrl}/og-default.png`,
    description:
      "D Chin Mart is an online shopping platform in Bangladesh for mobiles, laptops, electronics, accessories and EMI shopping.",
    address: POSTAL_ADDRESS_JSONLD,
    telephone: SUPPORT_PHONE,
    email: supportEmail,
    ...(SOCIAL_URLS.length > 0 && { sameAs: SOCIAL_URLS }),
    areaServed: {
      "@type": "Country",
      name: "Bangladesh",
    },
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer support",
        telephone: SUPPORT_PHONE,
        email: supportEmail,
        areaServed: "BD",
        availableLanguage: ["English", "Bengali"],
      },
    ],
  };

  return (
    <footer className="bg-[#0d1117] text-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: toJsonLd(organizationJsonLd),
        }}
      />

      <section className="border-b border-white/10">
        <div className="no-scrollbar mx-auto flex max-w-7xl gap-4 overflow-x-auto px-4 py-5 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-8">
          {trustItems.map((item) => {
            const Icon = item.icon;

            return (
              <div
                key={item.title}
                className="flex min-w-[13rem] shrink-0 items-center gap-3 lg:min-w-0"
              >
                <Icon className="size-4 shrink-0 text-white/50" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm text-white">{item.title}</p>
                  <p className="text-xs text-white/50">{item.subtitle}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-12">
          <div className="col-span-2 lg:col-span-4">
            <Link
              href="/"
              aria-label={`${siteName} home`}
              className="inline-flex text-xl font-medium text-white"
            >
              {siteName}
            </Link>

            <p className="mt-1 text-sm text-white/60">
              Online shopping and EMI marketplace in Bangladesh
            </p>

            <h2 className="sr-only">Online Shopping in Bangladesh</h2>

            <p className="mt-5 max-w-md text-sm leading-relaxed text-white/60">
              D Chin Mart is a trusted online shopping platform in Bangladesh
              for mobiles, laptops, electronics, accessories and EMI shopping.
              Shop quality products with secure checkout, cash on delivery and
              nationwide delivery.
            </p>

            {/* The contact block is the one place in the footer that matters:
                a real address, a real number, a real person to call. */}
            <div className="mt-6 rounded-xl border border-white/10 p-5">
              <p className="text-sm text-white">Need help</p>

              <p className="mt-1 text-sm text-white/60">
                Contact our support team before placing an order
              </p>

              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-white/15 px-4 text-sm font-medium text-white transition-colors hover:bg-white/10"
                >
                  <MessageCircle className="size-4 text-white/60" />
                  WhatsApp
                </a>

                <a
                  href={phoneHref}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-white/15 px-4 text-sm font-medium text-white transition-colors hover:bg-white/10"
                >
                  <Phone className="size-4 text-white/60" />
                  Call now
                </a>
              </div>
            </div>

            <div className="mt-6 space-y-3 text-sm text-white/60">
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 size-4 shrink-0 text-white/40" />
                <span>{BUSINESS_ADDRESS_LINE}</span>
              </div>

              <div className="flex items-center gap-3">
                <Phone className="size-4 shrink-0 text-white/40" />
                <a
                  href={phoneHref}
                  className="tabular-nums transition-colors hover:text-white"
                >
                  {phoneNumber}
                </a>
              </div>

              <div className="flex items-center gap-3">
                <Mail className="size-4 shrink-0 text-white/40" />
                <a
                  href={`mailto:${supportEmail}`}
                  className="transition-colors hover:text-white"
                >
                  {supportEmail}
                </a>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-2">
              {socialLinks.map((item) => {
                const Icon = item.icon;

                return (
                  <a
                    key={item.label}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${siteName} ${item.label}`}
                    className="flex size-9 items-center justify-center rounded-full border border-white/10 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <Icon className="size-4" />
                  </a>
                );
              })}
            </div>
          </div>

          <div className="col-span-2 lg:col-span-3">
            <h3 className="text-sm font-medium text-white">Shop categories</h3>

            <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2.5 lg:grid-cols-1">
              {shopLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="flex items-baseline gap-2 text-sm text-white/60 transition-colors hover:text-white"
                  >
                    <span className="flex-1 truncate">{link.label}</span>

                    {typeof link.count === "number" && (
                      <span className="shrink-0 text-xs tabular-nums text-white/40">
                        {link.count}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-2">
            <h3 className="text-sm font-medium text-white">Customer service</h3>

            <ul className="mt-4 space-y-2.5">
              {customerLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-white/60 transition-colors hover:text-white"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h3 className="text-sm font-medium text-white">Company</h3>

            <ul className="mt-4 space-y-2.5">
              {companyLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-white/60 transition-colors hover:text-white"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>

            <div className="mt-8 hidden rounded-xl border border-white/10 p-5 sm:block">
              <div className="flex items-center gap-2">
                <CreditCard className="size-4 shrink-0 text-white/50" aria-hidden="true" />
                <h4 className="text-sm text-white">Buy now, pay later</h4>
              </div>

              <p className="mt-2 text-sm leading-relaxed text-white/60">
                Eligible products can be purchased with EMI or instalment
                facilities from D Chin Mart.
              </p>

              <Link
                href="/allproducts"
                className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-md border border-white/15 px-4 text-sm font-medium text-white transition-colors hover:bg-white/10"
              >
                Apply for EMI
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 text-sm text-white/50 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <p className="tabular-nums">
            © {year} {siteName}
          </p>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link
              href="/privacy-policy"
              className="transition-colors hover:text-white"
            >
              Privacy policy
            </Link>

            <Link
              href="/terms-and-conditions"
              className="transition-colors hover:text-white"
            >
              Terms and conditions
            </Link>

            <Link
              href="/return-policy"
              className="transition-colors hover:text-white"
            >
              Return policy
            </Link>
          </div>

          <p>
            Developed by{" "}
            <a
              href="https://www.facebook.com/jahirulislam.emon.18"
              target="_blank"
              rel="noopener noreferrer"
              className="text-white/70 transition-colors hover:text-white"
            >
              Jahirul Islam Emon
            </a>
          </p>
        </div>
      </section>
    </footer>
  );
};

export default Footer;