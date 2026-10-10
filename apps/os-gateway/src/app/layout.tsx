import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  // Truth Pass (SEO batch, issue #103): fixed the eaten-word description
  // ("Buy , natural farming vegetables"), added a title template so pages
  // get distinct titles, and set metadataBase for correct OG/canonical URLs.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://vertical-apps.vercel.app'),
  title: {
    default: "Jayeone Farms — Fresh Natural Vegetables, Direct from Farm",
    template: "%s | Jayeone Farms",
  },
  description: "Buy natural-farming vegetables directly from the farmer. AI-assisted quality checks, fresh harvest-to-door delivery, no middlemen.",
  icons: {
    icon: "/favicon.svg",
  },
  openGraph: {
    title: "Jayeone Farms — Fresh Natural Vegetables",
    description: "Buy natural-farming vegetables directly from the farmer. AI-assisted quality checks. Fresh delivery.",
    type: "website",
    locale: "en_IN",
    siteName: "Jayeone Farms",
  },
  keywords: ["natural vegetables", "farm to table", "Jayeone Farms", "fresh vegetables", "Andhra Pradesh"],
};

import { ThemeProvider } from "../components/theme-provider";
import { BottomNav } from "../components/bottom-nav";
import { FieldReporterFAB } from "../components/layout/field-reporter-fab";
import { FarmAlertBanner } from "../components/layout/farm-alert-banner";
import { SovereignSecurityProvider } from '@/lib/providers/SovereignSecurityProvider';
import { SWRegistration } from "../components/layout/sw-registration";
import { WeatherProvider } from "@/lib/providers/WeatherProvider";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { CSPostHogProvider } from "../components/providers/posthog-provider";
import { JayeoneErrorBoundary } from "../components/shared/error-boundary";
import { WebVitals } from "../components/providers/web-vitals";

import { Inter } from 'next/font/google';
import { unstable_cache } from 'next/cache';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });

const getCachedWeather = unstable_cache(async () => {
    const supabase = getSupabaseServerAdmin();
    try {
        const { data: farmer } = await supabase
            .from('farmers')
            .select('lat, lng, area')
            .not('lat', 'is', null)
            .limit(1).single();
        if (!farmer?.lat || !farmer?.lng) return null;
        const res = await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${farmer.lat}&longitude=${farmer.lng}&current=temperature_2m,relative_humidity_2m&daily=temperature_2m_max&timezone=auto&forecast_days=1`
        );
        if (!res.ok) return null;
        const weatherData = await res.json();
        return {
            temp: weatherData.current?.temperature_2m || 28,
            humidity: weatherData.current?.relative_humidity_2m || 60,
            location: farmer.area || 'Narpala Hub',
            isHighHeatEvent: weatherData.daily?.temperature_2m_max?.[0] > 38 || false
        };
    } catch { return null; }
},
['farm-weather-layout'],
{ revalidate: 3600 }
);

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // --- BATCH 3: Global Weather Telemetry (Once and for All) ---
  const initialWeather = await getCachedWeather();
  return (
    <html lang="en" suppressHydrationWarning className={inter.variable}>
      <head>
        <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''} />
        {/* Truth Pass: Razorpay preconnect + SDK removed — zero call sites
            existed for window.Razorpay in the gateway; the script only added
            page weight and a self-mounted risk iframe on every route. The
            online-payment modal ships in the fast-follow PR (with the Value
            Quick-Add), where checkout actually invokes it. */}
      </head>
      <body className={`${inter.className} antialiased`}>
        {/* V2 Pillar 4 note (truth pass): the global Razorpay checkout.js
            load is REMOVED — see head comment above. */}
        
        <CSPostHogProvider>
          <WebVitals />
          <JayeoneErrorBoundary>
            <ThemeProvider
              attribute="class"
              defaultTheme="system"
              enableSystem
              disableTransitionOnChange
            >
              <SWRegistration />
              <WeatherProvider initialWeather={initialWeather}>
                <FarmAlertBanner />
                <SovereignSecurityProvider>
                    {children}
                    <FieldReporterFAB />
                </SovereignSecurityProvider>
              </WeatherProvider>
              <BottomNav />
            </ThemeProvider>
          </JayeoneErrorBoundary>
        </CSPostHogProvider>
      </body>
    </html>
  );
}
