import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineWhisper } from '../src/index.js';
import { UNAVAILABLE, fetchPreview, fetchStatus, parsePreview } from '../src/sylo.js';

describe('parsePreview', () => {
  it('rejects a reply that is not shaped as the protocol says', () => {
    expect(parsePreview({})).toBeNull();
    expect(parsePreview({ preview: { id: 'x' } })).toBeNull();
    expect(parsePreview({ preview: { id: 'x', kind: 'new_page', type: 't', path: '/', label: 'l', status: 'weird', version: 1, expiresAt: 'x', liveUrl: null } })).toBeNull();
  });
});

describe('fetchPreview and fetchStatus', () => {
  const whisper = defineWhisper({ siteId: '11111111-2222-3333-4444-555555555555', source: 'https://sylo.test', templates: {} });
  const KEY = 'k'.repeat(43);
  const status = { status: 'waiting', version: 1, approved: null, liveUrl: null };
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends the key in the X-Whisper-Key header and never in the address', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(status)));
    await fetchStatus(whisper, KEY);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://sylo.test/api/whisper/v1/sites/11111111-2222-3333-4444-555555555555/preview/status');
    expect(String(url)).not.toContain(KEY);
    expect(init.headers['X-Whisper-Key']).toBe(KEY);
  });
  it('is null for 404 and for a key or site of the wrong shape, UNAVAILABLE for everything else', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 404 }));
    expect(await fetchStatus(whisper, KEY)).toBeNull();
    expect(await fetchStatus(whisper, 'short')).toBeNull();
    expect(await fetchPreview(defineWhisper({ siteId: '', templates: {} }), KEY)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (const status of [429, 500, 502, 503, 401]) {
      fetchMock.mockResolvedValueOnce(new Response('{}', { status }));
      expect(await fetchStatus(whisper, KEY)).toBe(UNAVAILABLE);
      fetchMock.mockResolvedValueOnce(new Response('{}', { status }));
      expect(await fetchPreview(whisper, KEY)).toBe(UNAVAILABLE);
    }
    fetchMock.mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'));
    expect(await fetchStatus(whisper, KEY)).toBe(UNAVAILABLE);
    fetchMock.mockResolvedValueOnce(new Response('{"nonsense":1}'));
    expect(await fetchStatus(whisper, KEY)).toBe(UNAVAILABLE);
  });
  it('never logs more than 6 characters of the key', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    await fetchStatus(whisper, KEY);
    expect(JSON.stringify((console.error as any).mock.calls)).not.toContain('k'.repeat(7));
  });
});
