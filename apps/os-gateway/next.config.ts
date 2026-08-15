import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const nextConfig: NextConfig = {
  // Proxy handles: Supabase session refresh, admin auth, edge rate limiting.
  // experimental: { proxyPrefetch: 'strict' }, // removed: not supported by current Next types
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [390, 640, 750, 828, 1080, 1200],
    imageSizes: [16, 32, 48, 64, 96, 128, 256],
    minimumCacheTTL: 86400,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/**',
      }
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains; preload" },
          { 
            key: "Content-Security-Policy", 
            value: "default-src 'self'; script-src 'self' https://checkout.razorpay.com 'unsafe-inline'; connect-src 'self' https://*.supabase.co https://api.anthropic.com https://api.groq.com https://generativelanguage.googleapis.com https://us.i.posthog.com https://api.together.xyz https://*.ingest.sentry.io https://*.ingest.us.sentry.io wss://*.supabase.co; img-src 'self' data: blob: https://*.supabase.co https://images.unsplash.com; style-src 'self' 'unsafe-inline'; frame-src 'self' https://checkout.razorpay.com; font-src 'self' data: https://fonts.gstatic.com;" 
          },
        ],
      },
    ];
  },
};

const isProduction = process.env.NODE_ENV === "production";
const hasSentry = Boolean(process.env.SENTRY_AUTH_TOKEN);

export default (isProduction && hasSentry)
  ? withSentryConfig(nextConfig, {
      silent: true,
      org: "jayeone",
      project: "os-gateway",
      disableLogger: true,
      autoInstrumentMiddleware: false,
    })
  : nextConfig;


