import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ['sharp', 'exifr'],
  // Proxy handles: Supabase session refresh, admin auth, edge rate limiting.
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
    // F-9 (r220): dev-mode CSP must allow 'unsafe-eval' — the Next.js dev
    // runtime (webpack HMR / react-refresh) evaluates strings, and the
    // production-only script-src made every `next dev` page NON-INTERACTIVE
    // (EvalError on load; clicks silently dead). This was masked in CI by a
    // vacuous e2e assertion (checkout.spec "add to cart"). Production keeps
    // the strict policy — React prod bundles never need eval.
    const isDev = process.env.NODE_ENV === "development";
    const scriptSrc = `script-src 'self' https://checkout.razorpay.com 'unsafe-inline'${
      isDev ? " 'unsafe-eval'" : ""
    }`;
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
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(self), payment=(self \"https://checkout.razorpay.com\")"
          },
          {
            key: "Content-Security-Policy",
            value: `default-src 'self'; ${scriptSrc}; connect-src 'self' https://*.supabase.co https://api.anthropic.com https://api.groq.com https://generativelanguage.googleapis.com https://us.i.posthog.com https://api.together.xyz https://*.ingest.sentry.io https://*.ingest.us.sentry.io wss://*.supabase.co; img-src 'self' data: blob: https://*.supabase.co https://images.unsplash.com; style-src 'self' 'unsafe-inline'; frame-src 'self' https://checkout.razorpay.com; font-src 'self' data: https://fonts.gstatic.com;`,
          },
        ],
      },
    ];
  },
};

let finalConfig = nextConfig;
if (process.env.NODE_ENV === "production" && process.env.SENTRY_AUTH_TOKEN) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { withSentryConfig } = require("@sentry/nextjs");
    finalConfig = withSentryConfig(nextConfig, {
      silent: true,
      org: "jayeone",
      project: "os-gateway",
      disableLogger: true,
      autoInstrumentMiddleware: false,
    });
  } catch {
    finalConfig = nextConfig;
  }
}

export default finalConfig;
