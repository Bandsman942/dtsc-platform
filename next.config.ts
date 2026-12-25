import type { NextConfig } from "next";
import bundleAnalyzer from "@next/bundle-analyzer";

// Only the two GitHub workflows can set this after mandatory pnpm type-check + lint.
// Vercel production and developer builds retain Next.js built-in checks.
const ciStaticChecksPassed =
  process.env.CI === "true" && process.env.DTSC_CI_STATIC_CHECKS_PASSED === "true";

const nextConfig: NextConfig = {
  typescript: { ignoreBuildErrors: ciStaticChecksPassed },
  eslint: { ignoreDuringBuilds: ciStaticChecksPassed },
  productionBrowserSourceMaps: false,
  outputFileTracingIncludes: {
    "/*": ["./docs/CHANGELOG.md", "./docs/changelog/*.md"],
  },
  experimental: {
    // DTSC has a large App Router surface. Keep production builds below Vercel's
    // memory ceiling without weakening type-checking, linting or the build gate.
    cpus: 2,
    webpackBuildWorker: true,
    webpackMemoryOptimizations: true,
    serverSourceMaps: false,
    staticGenerationMaxConcurrency: 2,
    staticGenerationMinPagesPerWorker: 50,
  },
  webpack(config, { dev }) {
    // Vercel restores the previous build cache before compilation. Disabling
    // Webpack's production cache avoids retaining and serializing the very large
    // DTSC module graph while the optimized bundles are being created.
    if (!dev) {
      config.cache = false;
    }
    return config;
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "images.pexels.com",
      },
    ],
  },
  async headers() {
    const securityHeaders = [
      { key: "X-DNS-Prefetch-Control", value: "on" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()",
      },
      {
        key: "Content-Security-Policy",
        value: [
          "default-src 'self'",
          // eval is only needed by the development compiler. Production keeps
          // 'unsafe-inline' for Next.js inline bootstrap scripts until nonces land.
          process.env.NODE_ENV === "production"
            ? "script-src 'self' 'unsafe-inline'"
            : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob: https:",
          // The rich announcement editors accept direct HTTPS video URLs.
          // SPA navigation keeps the initial document CSP; media-only permission
          // must be consistent across entry pages. Scripts/frames stay restricted.
          "media-src 'self' https:",
          "font-src 'self' data:",
          "connect-src 'self' https://api.openai.com https://*.supabase.co https://*.upstash.io https://*.zoho.com https://*.maishapay.online https://marchand.maishapay.online https://*.livekit.cloud wss://*.livekit.cloud https://*.livekit.io wss://*.livekit.io",
          "frame-ancestors 'none'",
          "base-uri 'self'",
          "form-action 'self'",
          "object-src 'none'",
        ].join("; "),
      },
    ];

    if (process.env.NODE_ENV === "production") {
      securityHeaders.push({
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains; preload",
      });
    }

    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default process.env.ANALYZE === "true"
  ? bundleAnalyzer({ enabled: true, openAnalyzer: false })(nextConfig)
  : nextConfig;
