import { describe, expect, it } from 'vitest';
import { isValidKey, safeHttpsUrl, safeSiteTarget } from '../src/safe.js';
import { whisperHeaders } from '../src/headers.js';
import { VERSION } from '../src/version.js';
import pkg from '../package.json' with { type: 'json' };

const KEY = 'A'.repeat(43);

describe('key shape', () => {
  it('accepts exactly 43 url-safe characters', () => {
    expect(isValidKey(KEY)).toBe(true);
    expect(isValidKey('a-_Z0'.repeat(8) + 'abc')).toBe(true);
  });
  it('rejects anything else', () => {
    for (const bad of [KEY.slice(1), KEY + 'A', KEY.slice(1) + '=', KEY.slice(1) + '/', KEY.slice(1) + '\n', '', undefined, 42]) {
      expect(isValidKey(bad)).toBe(false);
    }
  });
});

describe('links from SYLO', () => {
  it('allows a path only; an absolute address is cut down to its path and query', () => {
    expect(safeSiteTarget('/page/')).toBe('/page/');
    expect(safeSiteTarget('/page/?a=1')).toBe('/page/?a=1');
    expect(safeSiteTarget('https://anywhere.test/page/?a=1')).toBe('/page/?a=1');
    expect(safeSiteTarget('http://anywhere.test')).toBe('/');
    for (const bad of ['//evil.test/', 'https://x.test//evil.test/', 'javascript:alert(1)', '/\\evil.test', '/a\nb', '/a\u007f', 'page/', '', null, 5]) {
      expect(safeSiteTarget(bad)).toBeNull();
    }
  });
it('shows the review link only for https', () => {
    expect(safeHttpsUrl('https://app.leadsylo.com/x')).toBe('https://app.leadsylo.com/x');
    for (const bad of ['http://app.leadsylo.com/x', 'javascript:alert(1)', '/x', null]) expect(safeHttpsUrl(bad)).toBeNull();
  });
});

describe('whisperHeaders', () => {
  it('sets the preview and api headers', () => {
    const rules = whisperHeaders();
    const preview = Object.fromEntries(rules.find((r) => r.source === '/whisper-preview/:path*')!.headers.map((h) => [h.key, h.value]));
    expect(preview).toEqual({
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "frame-ancestors 'none'",
    });
    const api = Object.fromEntries(rules.find((r) => r.source === '/api/whisper/:path*')!.headers.map((h) => [h.key, h.value]));
    expect(api).toEqual({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  });
});

it('version matches package.json', () => expect(VERSION).toBe(pkg.version));
