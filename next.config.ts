import type { NextConfig } from "next";

const extraFrameOrigins = (process.env.PREVIEW_ALLOWED_FRAME_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter((s) => /^https?:\/\/[^;\s]+$/.test(s));

const frameSrcDirective = ["'self'", ...extraFrameOrigins].join(" ");

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/(portal|admin)/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: `frame-ancestors 'self'; frame-src ${frameSrcDirective}` },
        ],
      },
    ];
  },
};

export default nextConfig;
