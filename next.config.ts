import withBundleAnalyzer from "@next/bundle-analyzer";
import type { NextConfig } from "next";

const bundleAnalyzer = withBundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

const nextConfig: NextConfig = {
  turbopack: {},
  serverExternalPackages: ["pdfkit", "exceljs"],
  experimental: {
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
    optimizePackageImports: [
      "@phosphor-icons/react",
      "recharts",
      "@tanstack/react-virtual",
      "@dnd-kit/core",
      "@dnd-kit/sortable",
    ],
  },
  headers: async () => [
    {
      source: "/api/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-DNS-Prefetch-Control", value: "off" },
      ],
    },
    {
      // Static assets - aggressive caching
      source: "/:path*.(svg|png|jpg|jpeg|webp|ico|woff2|woff|ttf)",
      headers: [
        { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
      ],
    },
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains; preload" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=(), unload=(self)" },
        { key: "X-DNS-Prefetch-Control", value: "on" },
        {
          key: "Content-Security-Policy",
          value: [
            "default-src 'self'",
            "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://accounts.google.com https://www.gstatic.com",
            "style-src 'self' 'unsafe-inline' https://accounts.google.com https://www.gstatic.com",
            "img-src 'self' data: blob: https://www.gstatic.com https://lh3.googleusercontent.com https://*.akusaraproject.my.id https://*.public.blob.vercel-storage.com https://*.blob.vercel-storage.com",
            "media-src 'self' data: blob: https://*.akusaraproject.my.id https://*.public.blob.vercel-storage.com https://*.blob.vercel-storage.com",
            "font-src 'self' data: https://fonts.gstatic.com",
            "connect-src 'self' https://accounts.google.com https://www.gstatic.com https://play.google.com https://*.akusaraproject.my.id https://*.public.blob.vercel-storage.com https://*.blob.vercel-storage.com",
            "frame-src 'self' https://accounts.google.com https://www.gstatic.com",
            "frame-ancestors 'none'",
          ].join("; "),
        },
      ],
    },
  ],
};

export default bundleAnalyzer(nextConfig);
