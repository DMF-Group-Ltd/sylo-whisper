import type { MetadataRoute } from 'next';
import { WHISPER_ROBOTS_DISALLOW } from 'sylo-whisper';

const SITE = process.env.SITE_URL ?? 'http://localhost:3100';

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/', disallow: ['/api/', WHISPER_ROBOTS_DISALLOW] }, sitemap: `${SITE}/sitemap.xml` };
}
