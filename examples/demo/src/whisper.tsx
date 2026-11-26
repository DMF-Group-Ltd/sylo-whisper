import { defineWhisper } from 'sylo-whisper';
import LocationPage from '@/components/LocationPage';
import type { LocationPageData } from '@/content/types';

export const whisper = defineWhisper({
  siteId: process.env.WHISPER_SITE_ID ?? '',
  source: process.env.WHISPER_SOURCE, // default https://app.leadsylo.com
  templates: {
    // The preview's data has no path; the template is given it separately.
    location: (data, { path }) => <LocationPage d={{ ...(data as Omit<LocationPageData, 'path'>), path }} />,
  },
});
