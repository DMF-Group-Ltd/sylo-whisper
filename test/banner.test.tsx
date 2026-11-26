// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Banner, { type BannerProps } from '../src/banner.js';

const base: BannerProps = {
  previewKey: 'k'.repeat(43), kind: 'new_page', label: 'Tree surgeon in Altrincham', status: 'waiting', version: 1,
  expiresAt: '2026-12-10T11:00:00.000Z', reviewUrl: 'https://app.leadsylo.com/review/1', changes: [], approved: null, liveUrl: null,
};
const html = (p: Partial<BannerProps>) => renderToString(<Banner {...base} {...p} />).replace(/<!-- -->/g, '');

afterEach(cleanup);

describe('banner words', () => {
  it('waiting, new page', () => {
    const h = html({});
    expect(h).toContain('Preview, not live');
    expect(h).toContain('New page: Tree surgeon in Altrincham');
    expect(h).toContain('Only people with this link can see it. It is hidden from Google. Link expires 10 December.');
    expect(h).toContain('Review in SYLO');
    expect(h).toContain('target="_blank"');
    expect(h).toContain('rel="noopener noreferrer"');
    expect(h).not.toContain('Show what changed');
  });
  it('waiting, change: counts, and singular', () => {
    const changes = [1, 2, 3].map((n) => ({ label: `L${n}`, before: `b${n}`, after: `a${n}` }));
    const h = html({ kind: 'change', label: 'Home', changes });
    expect(h).toContain('Change to: Home');
    expect(h).toContain('3 changes from the live page. Hidden from Google. Link expires 10 December.');
    expect(h).toContain('Show what changed');
    expect(html({ kind: 'change', changes: changes.slice(0, 1) })).toContain('1 change from the live page.');
  });
  it('publishing', () => {
    const h = html({ status: 'publishing', approved: { by: 'Jo Smith', at: '2026-11-26T10:48:00.000Z' } });
    expect(h).toContain('Approved, publishing');
    expect(h).toContain('Approved by Jo Smith at 10:48');
    expect(h).toContain('The site is being updated. This usually takes a few minutes; this bar updates by itself.');
  });
  it('failed', () => {
    const h = html({ status: 'failed', approved: { by: 'Jo', at: '2026-11-26T10:48:00.000Z' } });
    expect(h).toContain('Not published');
    expect(h).toContain('Approved, but it could not be published');
    expect(h).toContain('Nothing has changed on the live site. Open it in SYLO to see why.');
    expect(h).toContain('Review in SYLO');
  });
  it('hides the review button unless the address is https', () => {
    expect(html({ reviewUrl: 'http://app.leadsylo.com/x' })).not.toContain('Review in SYLO');
    expect(html({ reviewUrl: 'javascript:alert(1)' })).not.toContain('Review in SYLO');
  });
  it('draws text as text, not HTML', () => {
    expect(html({ label: '<img src=x onerror=alert(1)>' })).not.toContain('<img');
  });
});

describe('banner in the browser', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('opens and closes the change panel', () => {
    render(<Banner {...base} kind="change" changes={[{ label: 'Page title', before: 'Old', after: 'New' }]} />);
    fireEvent.click(screen.getByText('Show what changed'));
    expect(screen.getByText('Page title')).toBeTruthy();
    expect(screen.getByText('Old')).toBeTruthy();
    expect(screen.getByText('New')).toBeTruthy();
    expect(screen.getByText('Before')).toBeTruthy();
    expect(screen.getByText('After')).toBeTruthy();
    fireEvent.click(screen.getByText('Hide what changed'));
    expect(screen.queryByText('Page title')).toBeNull();
  });

  it('polls every 15 seconds, shows the update line, and stops for good on live', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const answer = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
    render(<Banner {...base} />);
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockReturnValueOnce(answer({ status: 'waiting', version: 2, approved: null, liveUrl: null }));
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('/api/whisper/status/');
    expect(String(url)).not.toContain(base.previewKey);
    expect(init.headers['X-Whisper-Key']).toBe(base.previewKey);
    expect(screen.getByText(/This page has been updated\./)).toBeTruthy();
    expect(screen.getByText('Reload')).toBeTruthy();

    fetchMock.mockReturnValueOnce(answer({ status: 'live', version: 2, approved: { by: 'Jo', at: '2026-11-26T10:48:00.000Z' }, liveUrl: '/tree-surgeon-x/' }));
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(screen.getByText('This page is now live')).toBeTruthy();
    expect(screen.getByText('Open the live page').getAttribute('href')).toBe('/tree-surgeon-x/');
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('stops after a 404', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response('{}', { status: 404 })));
    vi.stubGlobal('fetch', fetchMock);
    render(<Banner {...base} />);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps polling after a 503 or a network error, backing off 30 s then 60 s, and back to 15 s after a success', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<Banner {...base} />);
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 503 }));
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockRejectedValueOnce(new TypeError('network'));
    await act(() => vi.advanceTimersByTimeAsync(29_000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ status: 'waiting', version: 1, approved: null, liveUrl: null })));
    await act(() => vi.advanceTimersByTimeAsync(59_000));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(fetchMock).toHaveBeenCalledTimes(3);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ status: 'waiting', version: 1, approved: null, liveUrl: null })));
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('announces changes politely to a screen reader', () => {
    expect(html({})).toContain('aria-live="polite"');
  });

  it('does not poll while the tab is hidden', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response('{}', { status: 500 })));
    vi.stubGlobal('fetch', fetchMock);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    render(<Banner {...base} />);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(fetchMock).not.toHaveBeenCalled();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });
});
