// Kept free of Next and React imports so next.config can load it.

export interface HeaderRule {
  source: string;
  headers: { key: string; value: string }[];
}

/** Rules for the `headers()` function in next.config. */
export function whisperHeaders(): HeaderRule[] {
  return [
    {
      source: '/whisper-preview/:path*',
      headers: [
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        { key: 'Cache-Control', value: 'private, no-store' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
      ],
    },
    {
      source: '/api/whisper/:path*',
      headers: [
        { key: 'Cache-Control', value: 'no-store' },
        { key: 'X-Robots-Tag', value: 'noindex' },
      ],
    },
  ];
}
