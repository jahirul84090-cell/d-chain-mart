// Single source of truth for the store's identity. Everything that shows the
// store name, URL, contact details or address (pages, emails, invoices,
// structured data) reads it from here, so the details can never disagree.
// Values can be overridden with environment variables; NEXT_PUBLIC_ ones are
// also available in the browser.

export const SITE_NAME =
  process.env.NEXT_PUBLIC_SITE_NAME || process.env.SITE_NAME || "D Chin Mart";

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.BASE_URL ||
  process.env.NEXT_PUBLIC_BASE_URL ||
  "https://dchinmart.com"
).replace(/\/+$/, "");

// Customer support contact.
export const SUPPORT_PHONE =
  process.env.NEXT_PUBLIC_SUPPORT_PHONE || "+8801923363194";
export const SUPPORT_PHONE_DISPLAY =
  process.env.NEXT_PUBLIC_SUPPORT_PHONE_DISPLAY || "+880 1923-363194";
export const SUPPORT_WHATSAPP = SUPPORT_PHONE.replace(/[^\d]/g, "");
// The mailbox customers actually reach. Set NEXT_PUBLIC_SUPPORT_EMAIL if you
// move to an address on your own domain.
export const SUPPORT_EMAIL =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "dchinmart@gmail.com";

// Physical address of the business.
export const BUSINESS_ADDRESS = {
  street: process.env.NEXT_PUBLIC_ADDRESS_STREET || "Mohonpur, Ramsagar",
  city: process.env.NEXT_PUBLIC_ADDRESS_CITY || "Dinajpur",
  region: process.env.NEXT_PUBLIC_ADDRESS_REGION || "Rangpur Division",
  postalCode: process.env.NEXT_PUBLIC_ADDRESS_POSTCODE || "5200",
  country: "Bangladesh",
  countryCode: "BD",
};
export const BUSINESS_ADDRESS_LINE = [
  BUSINESS_ADDRESS.street,
  BUSINESS_ADDRESS.city,
  BUSINESS_ADDRESS.country,
].join(", ");

// Social profiles. Only links that are set are shown; nothing points at a
// bare facebook.com / instagram.com home page.
export const SOCIAL_LINKS = {
  facebook:
    process.env.NEXT_PUBLIC_FACEBOOK_URL ||
    "https://www.facebook.com/profile.php?id=61561556205308",
  instagram: process.env.NEXT_PUBLIC_INSTAGRAM_URL || "",
  youtube: process.env.NEXT_PUBLIC_YOUTUBE_URL || "",
  tiktok: process.env.NEXT_PUBLIC_TIKTOK_URL || "",
};
export const SOCIAL_URLS = Object.values(SOCIAL_LINKS).filter(Boolean);

// Policy figures shown on pages and in structured data.
export const RETURN_WINDOW_DAYS = 7;

// Absolute URL for a path on this site.
export const absoluteUrl = (path = "/") =>
  `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;

// schema.org PostalAddress and Organization blocks, shared by every page that
// outputs structured data so the business details always match.
export const POSTAL_ADDRESS_JSONLD = {
  "@type": "PostalAddress",
  streetAddress: BUSINESS_ADDRESS.street,
  addressLocality: BUSINESS_ADDRESS.city,
  addressRegion: BUSINESS_ADDRESS.region,
  postalCode: BUSINESS_ADDRESS.postalCode,
  addressCountry: BUSINESS_ADDRESS.countryCode,
};

export const ORGANIZATION_ID = `${SITE_URL}#organization`;
