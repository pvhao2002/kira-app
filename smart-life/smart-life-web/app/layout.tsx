import type {Metadata, Viewport} from 'next';
import {Be_Vietnam_Pro, Noto_Serif} from 'next/font/google';
import {SiteFooter, SiteHeader} from '@/components/Chrome';
import {site} from '@/lib/site';
import './globals.css';

// Self-hosted at build, Vietnamese subset only (spec §10.4).
const ui = Be_Vietnam_Pro({subsets: ['vietnamese'], weight: ['400', '600', '700'], variable: '--font-ui', display: 'swap'});
const read = Noto_Serif({subsets: ['vietnamese'], weight: ['400', '700'], style: ['normal', 'italic'], variable: '--font-read', display: 'swap'});

export const metadata: Metadata = {
  metadataBase: new URL(site.origin),
  title: {default: `${site.name}: ${site.tagline}`, template: `%s | ${site.name}`},
  description: 'Hướng dẫn chọn đồ dùng học tập, làm việc và gia đình: tiêu chí rõ ràng, lý do chọn và điều cần lưu ý.',
  openGraph: {siteName: site.name, locale: 'vi_VN', type: 'website'}
};

export const viewport: Viewport = {themeColor: '#0F5F59'};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="vi" className={`${ui.variable} ${read.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a href="#noi-dung" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-10 focus:rounded focus:bg-white focus:px-3 focus:py-2">
          Bỏ qua tới nội dung
        </a>
        <SiteHeader/>
        <main id="noi-dung" className="flex-1">{children}</main>
        <SiteFooter/>
      </body>
    </html>
  );
}
