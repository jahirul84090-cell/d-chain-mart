import ClickToTop from "@/components/others/ClickTop";
import Footer from "@/components/others/Footer";
import HideOnRoutes from "@/components/others/HideOnRoutes";
import EcommerceHeader from "@/components/others/Header";
import WhatsAppButton from "@/components/others/WhatsAppButton";
import { getCategories, safely } from "@/lib/storefront";
import { toJsonLd } from "@/lib/jsonld";
import { ORGANIZATION_ID, SITE_NAME as siteName, SITE_URL as siteUrl } from "@/lib/site";


export const metadata = {
  metadataBase: new URL(siteUrl),

  title: {
    template: `%s | ${siteName}`,
    default:
      "D Chin Mart — Online Shopping in Bangladesh",
  },

  description:
    "Shop mobiles, laptops, electronics and accessories online in Bangladesh at D Chin Mart. Cash on delivery, EMI facilities and delivery across the country.",

  applicationName: siteName,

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
    url: siteUrl,
    siteName,
    locale: "en_BD",
    title: "D Chin Mart — Online Shopping in Bangladesh",
    description:
      "Shop mobiles, laptops, electronics and accessories online in Bangladesh with cash on delivery and EMI facilities.",
    images: [
      {
        url: `${siteUrl}/og-default.png`,
        width: 1200,
        height: 630,
        alt: "D Chin Mart — Online Shopping Bangladesh",
        type: "image/png",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    title:
      "D Chin Mart | Online Shopping for Mobiles & Electronics",
    description:
      "Shop mobiles, laptops, electronics and accessories online in Bangladesh with COD and EMI facilities.",
    images: [`${siteUrl}/og-default.png`],
  },

  icons: {
    icon: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },

  keywords: [
    "D Chin Mart",
    "D Chin Mart Bangladesh",
    "online shopping Bangladesh",
    "mobile price in Bangladesh",
    "laptop price in Bangladesh",
    "electronics shop Bangladesh",
    "EMI shopping Bangladesh",
    "cash on delivery Bangladesh",
    "buy now pay later Bangladesh",
  ],
};

export default async function MainLayout({ children }) {
  const categories = await safely(getCategories(), null);

  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteUrl}#website`,
    name: siteName,
    url: siteUrl,
    inLanguage: "en-BD",
    publisher: { "@id": ORGANIZATION_ID },
    potentialAction: {
      "@type": "SearchAction",
      target: `${siteUrl}/allproducts?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };

  return (
    // Classic sticky footer: this column fills at least the full viewport
    // height, and main (flex-1) absorbs any leftover space, so the footer
    // sits at the bottom of the screen on short pages instead of floating up
    // right under the content. Pages with enough content push it down and
    // scroll normally, exactly as before.
    <div className="flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLd(websiteJsonLd) }}
      />

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:shadow-lg focus:ring-2 focus:ring-primary"
      >
        Skip to content
      </a>
      <EcommerceHeader initialCategories={categories ?? undefined} />
      <ClickToTop />
      {/* A focused checkout: nothing pulling attention away from paying. */}
      <HideOnRoutes routes={["/checkout"]}>
        <WhatsAppButton />
      </HideOnRoutes>
      <main id="main-content" className="main-content flex-1 overflow-x-hidden">
        {children}
      </main>

      <Footer />
      {/* Room for the fixed bottom navigation on phones. */}
      <div className="h-14 md:hidden" aria-hidden="true" />
    </div>
  );
}