// Town pages, read from content/whisper/location/*.json when the site builds.
import { readWhisperPages } from 'sylo-whisper/content';
import type { LocationPageData } from './types';

export const LOCATIONS: LocationPageData[] = readWhisperPages<Omit<LocationPageData, 'path'>>({ type: 'location' }).map((p) => ({
  ...p.data,
  path: p.path,
}));

// Checked when the site builds: a clash stops the build instead of shadowing a page.
const TAKEN = new Set(['api', 'whisper-preview', 'sitemap.xml', 'robots.txt']);
for (const l of LOCATIONS) {
  if (TAKEN.has(l.path.slice(1, -1))) throw new Error(`LOCATIONS: path "${l.path}" is already used by another page on the site.`);
}

export const slugOfLocation = (path: string) => path.slice(1, -1);
