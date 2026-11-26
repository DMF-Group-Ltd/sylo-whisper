import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import LocationPage from '@/components/LocationPage';
import { LOCATIONS, slugOfLocation } from '@/content/locations';

// Town pages at the site root, one per approved content file. Any other root address is a 404.
export const dynamicParams = false;
export function generateStaticParams() {
  return LOCATIONS.map((l) => ({ slug: slugOfLocation(l.path) }));
}

const find = (slug: string) => LOCATIONS.find((l) => slugOfLocation(l.path) === slug);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const d = find((await params).slug);
  if (!d) return {};
  return { title: { absolute: d.metaTitle }, description: d.metaDescription, alternates: { canonical: d.path } };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const d = find((await params).slug);
  if (!d) notFound();
  return <LocationPage d={d} />;
}
