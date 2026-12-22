import type { NextConfig } from "next";

const extraFrameOrigins = (process.env.PREVIEW_ALLOWED_FRAME_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter((s) => /^https?:\/\/[^;\s]+$/.test(s));

const frameSrcDirective = ["'self'", ...extraFrameOrigins].join(" ");

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(portal|admin)/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
          { key: "Content-Security-Policy", value: `frame-ancestors 'self'; frame-src ${frameSrcDirective}` },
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
