import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Barlow_Condensed, Inter, JetBrains_Mono } from "next/font/google";
import { HideOn } from "@/components/hide-on";
import { SiteFooter } from "@/components/site-footer";
import { GuestBanner } from "@/components/guest-banner";
import { MotionObserver, PageShutter } from "@/components/motion";
import { SiteHeader } from "@/components/site-header";
import { Toaster } from "@/components/toaster";
import { site } from "@/content/site";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const barlowCondensed = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});
const jetbrainsMono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL) : undefined,
  title: { default: `${site.name} — ${site.tagline}`, template: `%s · ${site.name}` },
  description: site.description,
  openGraph: { title: site.fullName, description: site.description, type: "website", siteName: site.fullName },
  twitter: { card: "summary_large_image", title: site.fullName, description: site.description },
};

export const viewport: Viewport = { themeColor: "#1b1c1f", colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${barlowCondensed.variable} ${jetbrainsMono.variable} h-full`}
    >
      <body className="flex min-h-full flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-accent focus:px-4 focus:py-2 focus:text-bg">
          Skip to content
        </a>
        <SiteHeader />
        <Suspense fallback={null}>
          <GuestBanner />
        </Suspense>
        <main id="main" className="flex-1">{children}</main>
        {/* Comms fills the screen under the header, so it has no footer. */}
        <Suspense fallback={null}>
          <HideOn prefixes={["/comms"]}>
            <SiteFooter />
          </HideOn>
        </Suspense>
        <Toaster />
        <MotionObserver />
        <Suspense fallback={null}>
          <PageShutter />
        </Suspense>
      </body>
    </html>
  );
}
