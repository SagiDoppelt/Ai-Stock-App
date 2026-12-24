import type { Metadata, Viewport } from "next";
import { Heebo, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { AppOnly, MobileNav, Sidebar } from "@/components/layout/sidebar";
import { SearchBar } from "@/components/layout/search-bar";
import { MarketStatusBadge, ThemeToggle } from "@/components/layout/header-widgets";
import { DataModeBadge, PendingBadge, UserMenu } from "@/components/layout/user-menu";
import { AssistantLauncher } from "@/components/assistant/assistant-launcher";

const heebo = Heebo({ variable: "--font-heebo", subsets: ["hebrew", "latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "StockScope AI", template: "%s · StockScope AI" },
  description: "פלטפורמת מחקר מניות: סקירת שוק, חדשות, סינון מניות, ניתוח פונדמנטלי וטכני, מנוע הזדמנויות, מעקב תיק השקעות והסברים בעזרת AI.",
  applicationName: "StockScope",
  // iPhone reads these instead of the manifest when the site is added to the home screen.
  appleWebApp: { capable: true, title: "StockScope", statusBarStyle: "black" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#070b14" };

// Applies the saved theme before first paint to avoid a flash of the wrong theme.
const themeScript = `try{if(localStorage.getItem("theme")==="light")document.documentElement.classList.add("light")}catch(e){}`;

const pendingBadge = (
  <Suspense fallback={null}>
    <PendingBadge />
  </Suspense>
);

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="he" dir="rtl" className={`${heebo.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full font-sans">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-1 focus:text-white">
          דלג לתוכן
        </a>
        <div className="flex min-h-screen">
          <AppOnly>
            <Sidebar badge={pendingBadge} />
          </AppOnly>
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-bg/85 px-3 backdrop-blur sm:px-5">
              <AppOnly>
                <MobileNav badge={pendingBadge} />
                <SearchBar />
              </AppOnly>
              <div className="ms-auto flex items-center gap-2">
                <MarketStatusBadge />
                <Suspense fallback={null}>
                  <DataModeBadge />
                </Suspense>
                <ThemeToggle />
                <Suspense fallback={<span className="h-8 w-16" />}>
                  <UserMenu />
                </Suspense>
              </div>
            </header>
            <main id="main" className="mx-auto w-full max-w-[1400px] flex-1 px-3 pb-24 pt-5 sm:px-5">
              {children}
            </main>
          </div>
        </div>
        <Suspense fallback={null}>
          <AppOnly>
            <AssistantLauncher />
          </AppOnly>
        </Suspense>
      </body>
    </html>
  );
}
