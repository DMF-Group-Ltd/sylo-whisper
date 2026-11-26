// A stand-in for SYLO that answers the two addresses in docs/protocol.md for a few fixed keys (sent in the X-Whisper-Key header).
// No dependencies. Usage: PORT=4010 DEMO_URL=http://localhost:3100 node examples/fake-sylo/server.mjs
import { createServer } from 'node:http';

const PORT = Number(process.env.PORT ?? 4010);
const DEMO = (process.env.DEMO_URL ?? 'http://localhost:3100').replace(/\/+$/, '');
export const SITE_ID = '00000000-0000-4000-8000-000000000001';

// Fixed, made-up keys: exactly 43 characters of [A-Za-z0-9_-]. They protect nothing.
const key = (name) => name.padEnd(43, '_').slice(0, 43);
export const KEYS = {
  waitingNew: key('FakeWaitingNew'),
  waitingChange: key('FakeWaitingChange'),
  publishing: key('FakePublishing'),
  failed: key('FakeFailed'),
  live: key('FakeLive'),
  expired: key('FakeExpired'),
  liveAbsolute: key('FakeLiveAbsolute'), // liveUrl arrives as a full address: only its path may be used
  fault: key('FakeFault'), // SYLO answers 503 on both addresses
};

const data = {
  area: 'Altrincham',
  metaTitle: 'Tree surgeon in Altrincham | Demo Tree Care',
  metaDescription: 'Demo copy for a preview page.',
  h1: 'Tree surgeon in Altrincham',
  intro: 'This is a preview of a page that SYLO has written for the demo site.',
  sections: [
    { heading: 'Tree work in Altrincham', paragraphs: ['We look after trees across Altrincham and the villages around it.', 'A <b>tag</b> in the text is shown as text, never as HTML.'] },
    { heading: 'Why people ask us', paragraphs: ['Qualified, insured and tidy.'] },
  ],
  faqs: [{ q: 'Do you clear up afterwards?', a: 'Yes. We leave the site as we found it.' }],
  structuredData: [{ '@context': 'https://schema.org', '@type': 'LocalBusiness', name: 'Demo Tree Care', areaServed: 'Altrincham' }],
};

const base = {
  id: '00000000-0000-4000-8000-0000000000aa',
  type: 'location',
  path: '/tree-surgeon-altrincham/',
  label: 'Tree surgeon in Altrincham',
  version: 3,
  expiresAt: new Date(Date.now() + 10 * 86400_000).toISOString(),
  reviewUrl: 'https://app.leadsylo.com/portal/website/demo',
  data,
  changes: [],
  approved: null,
  liveUrl: null,
};
const approved = { by: 'Jo Smith', at: '2026-11-26T10:48:00.000Z' };

const previews = {
  [KEYS.waitingNew]: { ...base, kind: 'new_page', status: 'waiting' },
  [KEYS.waitingChange]: {
    ...base,
    kind: 'change',
    status: 'waiting',
    label: 'Tree surgeon in Altrincham',
    changes: [
      { label: 'Page title', before: 'Tree surgeon in Altrincham', after: 'Tree surgeon in Altrincham | Demo Tree Care' },
      { label: 'Introduction', before: 'Old introduction.', after: 'This is a preview of a page that SYLO has written for the demo site.' },
      { label: 'FAQ 1 answer', before: 'Yes.', after: 'Yes. We leave the site as we found it.' },
    ],
  },
  [KEYS.publishing]: { ...base, kind: 'new_page', status: 'publishing', approved },
  [KEYS.failed]: { ...base, kind: 'new_page', status: 'failed', approved },
  [KEYS.live]: { ...base, kind: 'new_page', status: 'live', data: null, approved, liveUrl: '/tree-surgeon-altrincham/' },
  [KEYS.liveAbsolute]: { ...base, kind: 'new_page', status: 'live', data: null, approved, liveUrl: 'https://elsewhere.example/tree-surgeon-altrincham/?from=sylo' },
};

const server = createServer((req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  // The key travels only in the X-Whisper-Key header. A key in the address is a plain 404.
  const m = /^\/api\/whisper\/v1\/sites\/([^/]+)\/preview(\/status)?$/.exec(new URL(req.url, 'http://x').pathname);
  if (req.method !== 'GET' || !m || m[1] !== SITE_ID) return send(404, { error: 'not_found' });
  const k = req.headers['x-whisper-key'];
  if (k === KEYS.fault) return send(503, { error: 'unavailable' });
  const p = typeof k === 'string' ? previews[k] : undefined; // the expired key is not in the table, so it is a plain 404 like any unknown key
  if (!p) return send(404, { error: 'not_found' });
  if (m[2]) return send(200, { status: p.status, version: p.version, approved: p.approved, liveUrl: p.liveUrl });
  return send(200, { preview: p });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`fake-sylo on http://127.0.0.1:${PORT}  (site ID ${SITE_ID})`);
  for (const [name, k] of Object.entries(KEYS)) console.log(`  ${name.padEnd(14)} ${DEMO}/whisper-preview/${k}/`);
});
