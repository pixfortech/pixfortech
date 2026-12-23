import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  // Development only: lets QA open the dev server from a second local origin (and any
  // extra hosts in QA_DEV_ORIGINS) to prove sessions and verification across origins.
  allowedDevOrigins: ["127.0.0.1", ...(process.env.QA_DEV_ORIGINS?.split(",").map((s) => s.trim()).filter(Boolean) ?? [])],
  outputFileTracingExcludes: {
    "/*": ["./data/**/*", "./storage/**/*", "./.env*", "./artifacts/**/*"],
  },
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/icon" }];
  },
  async headers() {
    return [
      {
        source: "/(portal|admin)/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
        ],
      },
      {
        source: "/(login|forgot-password|reset-password|verify-email|redirect)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
        ],
      },
      {
        source: "/((?!portal|admin|api|login|forgot-password|reset-password|verify-email|redirect|_next).*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Cache-Control", value: "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
        ],
      },
    ];
  },
};

export default nextConfig;
