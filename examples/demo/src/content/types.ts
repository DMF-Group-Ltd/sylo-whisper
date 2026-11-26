// The shape of the data a location page template expects.
export type LocationPageData = {
  path: string; // root level, one segment, trailing slash: "/tree-surgeon-stockport/"
  area: string;
  metaTitle: string; // the complete <title>
  metaDescription: string;
  h1: string;
  intro?: string;
  sections: { heading: string; paragraphs: string[] }[];
  faqs: { q: string; a: string }[];
  structuredData?: Record<string, unknown>[];
};
