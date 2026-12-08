import { SITE_URL } from "@/lib/site";

// Private areas need a login, so crawlers are kept out of them here.
// The sign-in pages are NOT listed: they are public and send a "noindex"
// header instead, which search engines can only see if they may fetch the page.
export default function robots() {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/dashboard",
          "/profile",
          "/details",
          "/orders",
          "/checkout",
          "/cart",
          "/wishlist",
          "/loans/",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
