// next.config.js

const isDev = process.env.NODE_ENV !== "production";
const hasAnalytics = !!process.env.NEXT_PUBLIC_GA_ID;

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${
    hasAnalytics ? " https://www.googletagmanager.com" : ""
  }`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://ik.imagekit.io https://lh3.googleusercontent.com https://www.googletagmanager.com https://www.google-analytics.com https://placehold.co https://cdn.dummyjson.com",
  "font-src 'self' data:",
  `connect-src 'self' https://ik.imagekit.io https://upload.imagekit.io${
    hasAnalytics
      ? " https://www.google-analytics.com https://*.google-analytics.com https://www.googletagmanager.com"
      : ""
  }${isDev ? " ws: wss:" : ""}`,
  "frame-src 'self' https://www.google.com https://maps.google.com",
  "media-src 'self' https://ik.imagekit.io",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  ...(isDev
    ? []
    : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,

  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/api/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },

  async redirects() {
    return [
      { source: "/product/:slug", destination: "/:slug", permanent: true },
      { source: "/dashboard/product", destination: "/dashboard/product/manage", permanent: false },
      { source: "/dashboard/order", destination: "/dashboard/order/manage", permanent: false },
    ];
  },

  images: {
    remotePatterns: [
      { protocol: "https", hostname: "ik.imagekit.io" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "placehold.co" },
      { protocol: "https", hostname: "cdn.dummyjson.com" },
    ],
  },
};

module.exports = nextConfig;