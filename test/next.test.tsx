import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import { defineWhisper } from '../src/index.js';
import { previewPage, whisperRoutes } from '../src/next.js';

const KEY = 'k'.repeat(43);
const SITE = '11111111-2222-3333-4444-555555555555';
const whisper = defineWhisper({
  siteId: SITE,
  source: 'https://sylo.test/',
  templates: { location: (d) => <main data-testid="tpl">{String(d.h1)}</main> },
});

const preview = (over: Record<string, unknown> = {}) => ({
  preview: {
    id: 'p1', kind: 'new_page', type: 'location', path: '/tree-surgeon-x/', label: 'Tree surgeon in X', status: 'waiting', version: 1,
    expiresAt: '2026-12-10T11:00:00.000Z', reviewUrl: 'https://sylo.test/review', data: { h1: 'Hello X' }, changes: [], approved: null, liveUrl: null,
    ...over,
  },
});
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

const run = (key: string) => previewPage(whisper).Page({ params: Promise.resolve({ key }) });

describe('previewPage', () => {
  it('draws the template and the banner for a waiting preview, asking SYLO as the protocol says', async () => {
    fetchMock.mockResolvedValue(reply(preview()));
    const out = await run(KEY);
    expect(out).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`https://sylo.test/api/whisper/v1/sites/${SITE}/preview`);
    expect(init.headers['X-Whisper-Key']).toBe(KEY);
    expect(init.cache).toBe('no-store');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it('is not found, without calling SYLO, for a key of the wrong shape', async () => {
    await expect(run('k'.repeat(42))).rejects.toThrow('NOT_FOUND');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('is not found for 404, 429, a server fault, a timeout and rubbish', async () => {
    for (const r of [() => reply({ error: 'not_found' }, 404), () => reply({ error: 'slow_down' }, 429), () => reply({}, 500), () => reply({ nonsense: 1 })]) {
      fetchMock.mockResolvedValueOnce(r());
      await expect(run(KEY)).rejects.toThrow('NOT_FOUND');
    }
    fetchMock.mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'));
    await expect(run(KEY)).rejects.toThrow('NOT_FOUND');
  });
  it('is not found for a type the site has no template for, and for a missing site ID', async () => {
    fetchMock.mockResolvedValue(reply(preview({ type: 'service' })));
    await expect(run(KEY)).rejects.toThrow('NOT_FOUND');
    const noSite = defineWhisper({ siteId: '', templates: {} });
    await expect(previewPage(noSite).Page({ params: Promise.resolve({ key: KEY }) })).rejects.toThrow('NOT_FOUND');
  });
  it('redirects a live preview to a path, whatever the host, and nowhere else', async () => {
    fetchMock.mockResolvedValueOnce(reply(preview({ status: 'live', data: null, liveUrl: '/tree-surgeon-x/' })));
    await expect(run(KEY)).rejects.toThrow('REDIRECT /tree-surgeon-x/');
    fetchMock.mockResolvedValueOnce(reply(preview({ status: 'live', data: null, liveUrl: 'https://other.test/tree-surgeon-x/?a=1' })));
    await expect(run(KEY)).rejects.toThrow('REDIRECT /tree-surgeon-x/?a=1');
    for (const liveUrl of ['//evil.test/', '/\\evil.test', 'javascript:alert(1)', null]) {
      fetchMock.mockResolvedValueOnce(reply(preview({ status: 'live', data: null, liveUrl })));
      await expect(run(KEY)).rejects.toThrow('NOT_FOUND');
    }
  });
  it('sets no-index metadata and a title', async () => {
    fetchMock.mockResolvedValue(reply(preview()));
    const meta = await previewPage(whisper).generateMetadata({ params: Promise.resolve({ key: KEY }) });
    expect(meta).toEqual({ title: { absolute: 'Preview: Tree surgeon in X' }, robots: { index: false, follow: false } });
  });
  it('is always dynamic', () => expect(previewPage(whisper).dynamic).toBe('force-dynamic'));
});

describe('whisperRoutes', () => {
  const { GET } = whisperRoutes(whisper);
  it('answers health as the protocol says', async () => {
    const res = await call(['health']);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ whisper: 'node', version: '0.2.0', siteId: SITE, types: ['location'] });
  });
  const call = (path: string[], key?: string) =>
    GET(new Request(`https://site.test/api/whisper/${path.join('/')}`, { headers: key === undefined ? {} : { 'X-Whisper-Key': key } }), { params: Promise.resolve({ path }) });

  it('forwards status for a good key from the header, to SYLO in the same header', async () => {
    fetchMock.mockResolvedValue(reply({ status: 'publishing', version: 3, approved: { by: 'Jo', at: '2026-11-26T10:00:00Z' }, liveUrl: null, extra: 'dropped' }));
    const res = await call(['status'], KEY);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`https://sylo.test/api/whisper/v1/sites/${SITE}/preview/status`);
    expect(init.headers['X-Whisper-Key']).toBe(KEY);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ status: 'publishing', version: 3, approved: { by: 'Jo', at: '2026-11-26T10:00:00Z' }, liveUrl: null });
  });
  it('ignores a key in the query string', async () => {
    const res = await GET(new Request(`https://site.test/api/whisper/status?key=${KEY}`), { params: Promise.resolve({ path: ['status'] }) });
    expect(res.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('gives a plain 404 for a bad or missing key, a SYLO 404, and other paths', async () => {
    expect((await call(['status'], 'short')).status).toBe(404);
    expect((await call(['status'])).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(reply({ error: 'not_found' }, 404));
    expect((await call(['status'], KEY)).status).toBe(404);
    expect((await call(['other'])).status).toBe(404);
    expect((await call(['health', 'x'])).status).toBe(404);
  });
  it('gives 503 unavailable, no-store, for a SYLO 429, 5xx, timeout or rubbish', async () => {
    const answers = [() => reply({ error: 'slow_down' }, 429), () => reply({}, 500), () => reply({}, 503), () => reply({ nonsense: 1 })];
    for (const r of answers) {
      fetchMock.mockResolvedValueOnce(r());
      const res = await call(['status'], KEY);
      expect(res.status).toBe(503);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: 'unavailable' });
    }
    fetchMock.mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'));
    expect((await call(['status'], KEY)).status).toBe(503);
  });
});
