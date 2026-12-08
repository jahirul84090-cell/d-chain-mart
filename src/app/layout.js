import "./globals.css";
import { Jost } from "next/font/google";
import Script from "next/script";
import Provider from "@/components/Provider";
import { SITE_NAME, SITE_URL } from "@/lib/site";

const jost = Jost({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

const GOOGLE_VERIFICATION = process.env.GOOGLE_SITE_VERIFICATION || "";
const BING_VERIFICATION = process.env.BING_SITE_VERIFICATION || "";
// Google Analytics 4 measurement ID (G-XXXXXXXXXX). Analytics only loads when
// this is set and matches that format.
const GA_ID = /^G-[A-Z0-9]{6,}$/.test(process.env.NEXT_PUBLIC_GA_ID || "")
  ? process.env.NEXT_PUBLIC_GA_ID
  : "";

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    template: `%s | ${SITE_NAME}`,
    default: `${SITE_NAME} — Online Shopping in Bangladesh`,
  },
  description:
    "Shop mobiles, laptops, electronics and more online in Bangladesh with fast delivery, cash on delivery and EMI.",
  applicationName: SITE_NAME,
  formatDetection: { telephone: false },
  // Search Console / Bing Webmaster ownership checks. Set the codes in the
  // environment; nothing is output while they are empty.
  ...((GOOGLE_VERIFICATION || BING_VERIFICATION) && {
    verification: {
      ...(GOOGLE_VERIFICATION && { google: GOOGLE_VERIFICATION }),
      ...(BING_VERIFICATION && { other: { "msvalidate.01": BING_VERIFICATION } }),
    },
  }),
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b72c4",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={jost.variable} suppressHydrationWarning>
      <body
        className="font-sans antialiased bg-background text-foreground"
      >
        <Provider>{children}</Provider>
        {GA_ID && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
              strategy="afterInteractive"
            />
            <Script id="ga4" strategy="afterInteractive">
              {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');`}
            </Script>
          </>
        )}
      </body>
    </html>
  );
}
