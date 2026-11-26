import type { Metadata } from 'next';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? 'http://localhost:3100'),
  title: { default: 'Demo Tree Care', template: '%s | Demo Tree Care' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body style={{ margin: 0 }}>
        {/* A fixed header, as most sites have, to show the preview bar sits above it. */}
        <header data-site-header style={{ position: 'fixed', top: 0, left: 0, right: 0, height: 56, background: '#2d5a27', color: '#fff', display: 'flex', alignItems: 'center', padding: '0 16px', fontFamily: 'sans-serif', zIndex: 50 }}>
          Demo Tree Care
        </header>
        <div style={{ paddingTop: 56 }}>{children}</div>
      </body>
    </html>
  );
}
