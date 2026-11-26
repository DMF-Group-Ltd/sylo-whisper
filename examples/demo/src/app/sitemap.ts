import type { MetadataRoute } from 'next';
import { LOCATIONS } from '@/content/locations';

const SITE = process.env.SITE_URL ?? 'http://localhost:3100';

// Previews are never listed: only the home page and approved pages.
export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', ...LOCATIONS.map((l) => l.path)].map((p) => ({ url: SITE + p }));
}
