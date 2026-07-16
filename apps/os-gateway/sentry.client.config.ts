import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampler: (samplingContext) => {
    if (samplingContext.request?.url?.includes("/api/health") || samplingContext.name?.includes("/api/health")) {
      return 0;
    }
    return 0.1; // 10% sampling in production to manage costs
  },
  debug: false,
  sendDefaultPii: false, // V2 Privacy: Do not send cookies or IP addresses by default
});
