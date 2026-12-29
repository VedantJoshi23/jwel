import type { Metadata } from 'next';
import { Toaster } from 'sonner';
import './globals.css';
import { QueryProvider } from '@/providers/query-provider';
import { brand } from '@/lib/brand';
import { fontVariables } from './fonts';

// robots.txt is advisory — crawlers that ignore it still honour a noindex
// directive, and a URL already known to Google is re-crawled regardless of
// what robots.txt says. Both are needed to keep a demo deployment out of
// search results. Same build-time flag as DemoModeBanner and robots.ts.
const isDemoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

export const metadata: Metadata = {
  title: {
    default: brand.seo.defaultTitle,
    template: brand.seo.titleTemplate,
  },
  description: brand.seo.defaultDescription,
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
  ...(isDemoMode && { robots: { index: false, follow: false, nocache: true } }),
  openGraph: {
    type: 'website',
    siteName: brand.seo.siteName,
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVariables}>
      {/* suppressHydrationWarning: browser extensions (e.g. Grammarly) inject
          data-gr-* attributes onto <body> before React hydrates, which is a
          client-only DOM mutation React can't and shouldn't try to reconcile. */}
      <body className="flex min-h-screen flex-col" suppressHydrationWarning>
        {/* Stays here so it is the first focusable element on every page. Each
            route group supplies its own #main-content target: the storefront's
            via SiteChrome, the admin's on its own <main>. */}
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <QueryProvider>{children}</QueryProvider>
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
