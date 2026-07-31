import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Jayeone Farms — Fresh Natural Vegetables, Direct from Farm",
  description: "Buy , natural farming vegetables directly from the farmer. AI-scanned quality. Fresh delivery. Zero middlemen.",
  icons: {
    icon: "/favicon.svg",
  },
  openGraph: {
    title: "Jayeone Farms — Fresh Natural Vegetables",
    description: "Buy natural vegetables directly from the farm. AI-scanned. Chemical-free. Fresh delivery.",
    type: "website",
    locale: "en_IN",
    siteName: "Jayeone Farms",
  },
  keywords: ["natural vegetables", "organic", "farm to table", "Jayeone Farms", "chemical free", "fresh vegetables", "Andhra Pradesh"],
};

import { ThemeProvider } from "../components/theme-provider";
import { BottomNav } from "../components/bottom-nav";
import { FieldReporterFAB } from "../components/layout/field-reporter-fab";
import { FarmAlertBanner } from "../components/layout/farm-alert-banner";
import { SovereignSecurityProvider } from '@/lib/providers/SovereignSecurityProvider';
import { MarketplaceProvider } from '@/lib/providers/MarketplaceProvider';
import { SWRegistration } from "../components/layout/sw-registration";
import { WeatherProvider } from "@/lib/providers/WeatherProvider";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { CSPostHogProvider } from "../components/providers/posthog-provider";
import { JayeoneErrorBoundary } from "../components/shared/error-boundary";
import { WebVitals } from "../components/providers/web-vitals";
import ClientScript from "../components/client-script";

import { Inter } from 'next/font/google';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // --- BATCH 3: Global Weather Telemetry (Once and for All) ---
  const supabase = getSupabaseServerAdmin();
  let initialWeather = null;

  try {
    const { data: farmer } = await supabase
      .from('customers')
      .select('lat, lng, area')
      .limit(1)
      .single();

    if (farmer?.lat && farmer?.lng) {
      const weatherRes = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${farmer.lat}&longitude=${farmer.lng}&current=temperature_2m,relative_humidity_2m&daily=temperature_2m_max&timezone=auto&forecast_days=1`,
        { next: { revalidate: 3600 } }
      );
      const weatherData = await weatherRes.json();
      
      initialWeather = {
        temp: weatherData.current?.temperature_2m || 28,
        humidity: weatherData.current?.relative_humidity_2m || 60,
        location: farmer.area || 'Narpala Hub',
        isHighHeatEvent: weatherData.daily?.temperature_2m_max?.[0] > 38 || false
      };
    }
  } catch (e) {
    console.warn("Global weather fetch failed, using safe defaults.", e);
  }
  return (
    <html lang="en" suppressHydrationWarning className={inter.variable}>
      <body className={`${inter.className} antialiased`}>
        {/* V2 Pillar 4: Force any heavy 3rd-party scripts (like Razorpay) into lazyOnload to prevent CLS */}
        <ClientScript strategy="lazyOnload" id="razorpay-sdk" src="https://checkout.razorpay.com/v1/checkout.js" />
        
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
                  <MarketplaceProvider>
                    {children}
                    <FieldReporterFAB />
                  </MarketplaceProvider>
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
