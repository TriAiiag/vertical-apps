import type { Metadata } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-source-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "TriAiiag — Applied AI for agriculture and the physical world",
    template: "%s | TriAiiag",
  },
  description:
    "India-based venture building Jayeone OS and applied research in agriculture, geospatial intelligence and AI engineering.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${sourceSerif.variable}`}>
      <body className="bg-background font-sans text-foreground antialiased selection:bg-primary/20">
        {children}
      </body>
    </html>
  );
}
