import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import WhisperBanner from './banner.js';
import { isValidKey, safeHttpsUrl, safeSiteTarget } from './safe.js';
import { UNAVAILABLE, fetchPreview, fetchStatus } from './sylo.js';
import { VERSION } from './version.js';
import type { Whisper } from './types.js';

export { whisperHeaders } from './headers.js';
export { WHISPER_ROBOTS_DISALLOW, defineWhisper } from './index.js';

type PageProps = { params: Promise<{ key: string }> };

/**
 * The preview page. In app/whisper-preview/[key]/page.tsx:
 *   const preview = previewPage(whisper);
 *   export default preview.Page;
 *   export const generateMetadata = preview.generateMetadata;
 *   export const dynamic = 'force-dynamic';
 */
export function previewPage(whisper: Whisper) {
  // One call to SYLO per request, shared by the page and its metadata.
  const load = cache(async (key: string) => (isValidKey(key) ? fetchPreview(whisper, key) : null));
  // A SYLO fault looks exactly like not found to a person.
  const found = async (key: string) => {
    const p = await load(key);
    return p === UNAVAILABLE ? null : p;
  };

  async function Page({ params }: PageProps) {
    const { key } = await params;
    const preview = await found(key);
    if (!preview) return notFound();
    const template = whisper.templates[preview.type];
    if (!template) return notFound();
    if (preview.status === 'live') {
      const target = safeSiteTarget(preview.liveUrl);
      if (!target) return notFound();
      redirect(target);
    }
    if (!preview.data) return notFound();
    return (
      <>
        <WhisperBanner
          previewKey={key}
          kind={preview.kind}
          label={preview.label}
          status={preview.status}
          version={preview.version}
          expiresAt={preview.expiresAt}
          reviewUrl={safeHttpsUrl(preview.reviewUrl)}
          changes={preview.changes}
          approved={preview.approved}
          liveUrl={safeSiteTarget(preview.liveUrl)}
        />
        {template(preview.data, { path: preview.path })}
      </>
    );
  }

  async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { key } = await params;
    const preview = await found(key);
    const robots = { index: false, follow: false };
    return preview ? { title: { absolute: `Preview: ${preview.label}` }, robots } : { robots };
  }

  return { Page, generateMetadata, dynamic: 'force-dynamic' as const };
}

const NO_STORE = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
const notFoundReply = () => Response.json({ error: 'not_found' }, { status: 404, headers: NO_STORE });

/**
 * The site's own routes. In app/api/whisper/[...path]/route.ts:
 *   export const { GET } = whisperRoutes(whisper);
 */
export function whisperRoutes(whisper: Whisper) {
  async function GET(request: Request, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
    const { path } = await ctx.params;
    if (path.length === 1 && path[0] === 'health') {
      return Response.json(
        { whisper: 'node', version: VERSION, siteId: whisper.siteId, types: Object.keys(whisper.templates) },
        { headers: NO_STORE },
      );
    }
    if (path.length === 1 && path[0] === 'status') {
      const key = request.headers.get('x-whisper-key');
      if (!isValidKey(key)) return notFoundReply();
      const reply = await fetchStatus(whisper, key);
      if (reply === UNAVAILABLE) return Response.json({ error: 'unavailable' }, { status: 503, headers: NO_STORE });
      return reply ? Response.json(reply, { headers: NO_STORE }) : notFoundReply();
    }
    return notFoundReply();
  }
  return { GET };
}
