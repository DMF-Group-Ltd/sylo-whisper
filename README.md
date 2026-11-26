# sylo-whisper

`sylo-whisper` shows SYLO's page previews on a Next.js site and reads approved pages from the site's own repo. SYLO writes a page, a person opens a private link and sees it in the site's real design with a bar across the top, and approves it inside SYLO. The approved page then arrives in the site's own repo as a file. Nothing is stored on the site's server, and removing this package later leaves every approved page in place.

It is for websites connected to the SYLO service (leadsylo.com). See `LICENSE`.

## Requirements

Next.js 15 or newer (tested on 16.4) using the App Router, React 19, and Node `^20.19.0 || >=22.12.0` (Next 16 loads `next.config.ts` with `require`, and this package is ESM-only, which fails on older Node). No other dependencies.

## Install

```sh
npm install https://github.com/DMF-Group-Ltd/sylo-whisper/releases/download/v0.2.0/sylo-whisper-0.2.0.tgz
```

## The four files

Add these files to the site. Each one is a few lines. (Steps 5 and 6 below are small additions to files the site already has.)

**1. `src/whisper.tsx`** (the site's map from page type to its own template)

```tsx
import { defineWhisper } from 'sylo-whisper';
import LocationPage from '@/components/location/LocationPage';
import type { LocationPageData } from '@/content/types';

export const whisper = defineWhisper({
  siteId: process.env.WHISPER_SITE_ID ?? '',
  source: process.env.WHISPER_SOURCE, // optional, defaults to https://app.leadsylo.com
  templates: {
    // The preview's data does not hold the page address; it is given separately.
    location: (data, { path }) => <LocationPage d={{ ...(data as Omit<LocationPageData, 'path'>), path }} />,
  },
});
```

**2. `src/app/whisper-preview/[key]/page.tsx`**

```tsx
import { previewPage } from 'sylo-whisper/next';
import { whisper } from '@/whisper';

const preview = previewPage(whisper);
export default preview.Page;
export const generateMetadata = preview.generateMetadata;
export const dynamic = 'force-dynamic';
```

**3. `src/app/api/whisper/[...path]/route.ts`**

```ts
import { whisperRoutes } from 'sylo-whisper/next';
import { whisper } from '@/whisper';

export const { GET } = whisperRoutes(whisper);
```

**4. `next.config.ts`** (add the import and the `headers` function; keep your own settings, including `trailingSlash`)

```ts
import { whisperHeaders } from 'sylo-whisper/headers';

const nextConfig: NextConfig = {
  async headers() {
    return [...whisperHeaders()];
  },
};
```

Use `sylo-whisper/headers` here, not `sylo-whisper/next`: it loads without React or Next, which `next.config` needs. (`sylo-whisper/next` exports `whisperHeaders` too, for use anywhere else.)

**5. `robots.ts`** (one extra line in the disallow list, in the branch that allows indexing)

```ts
import { WHISPER_ROBOTS_DISALLOW } from 'sylo-whisper';
// ...
disallow: ['/api/', WHISPER_ROBOTS_DISALLOW],
```

If the site keeps a list of reserved top-level addresses (so no page or generated path can take them), add `whisper-preview` to it.

**6. The page list** (so approved pages are built and appear in the sitemap)

```ts
import { readWhisperPages } from 'sylo-whisper/content';

export const LOCATIONS = readWhisperPages<Omit<LocationPageData, 'path'>>({ type: 'location' }).map((p) => ({ ...p.data, path: p.path }));
```

Keep the site's own build checks (path clashes and so on) on that list. A bad content file throws and the build stops.

## Environment variables

| Name | Needed | What |
|---|---|---|
| `WHISPER_SITE_ID` | yes | The Site ID SYLO gives you. Not a secret: you may write it in code (`siteId: '...'`) or put it in `WHISPER_SITE_ID`. |
| `WHISPER_SOURCE` | no | SYLO's address. Defaults to `https://app.leadsylo.com`. For local work only. |

There is no key or secret to store. A site with no `WHISPER_SITE_ID` answers "not found" to every preview.

## The content folder

Each approved page is one file, committed to the repo by SYLO: `content/whisper/<type>/<slug>.json`.

```json
{
  "whisper": 1,
  "type": "location",
  "path": "/tree-surgeon-altrincham/",
  "data": { "area": "Altrincham", "h1": "...", "sections": [], "faqs": [] },
  "approved": { "by": "Jo Smith", "at": "2026-11-26T10:00:00Z" }
}
```

`data` is the site's own template data: text only. The file name must match the path (`tree-surgeon-altrincham.json`). `readWhisperPages` throws, naming the file, if a file is not valid JSON, has no `"whisper": 1`, has the wrong `type`, has a missing or malformed `path` or one that does not match the file name, or has no `data` or `approved`.

### Using the reader without this package

So approved pages never depend on this package staying installed, paste this into the site as its own code (it is the same check):

```ts
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const isObj = (v: any) => typeof v === 'object' && v !== null && !Array.isArray(v);

export function readPages(type: string, dir = 'content/whisper') {
  const folder = resolve(process.cwd(), dir, type);
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((f) => f.endsWith('.json')).sort().map((f) => {
    const file = `${dir}/${type}/${f}`;
    let j: any;
    try {
      j = JSON.parse(readFileSync(join(folder, f), 'utf8'));
    } catch {
      throw new Error(`${file} is not valid JSON`);
    }
    const slug = typeof j?.path === 'string' && /^\/[a-z0-9]+(-[a-z0-9]+)*\/$/.test(j.path) ? j.path.slice(1, -1) : null;
    if (!isObj(j) || j.whisper !== 1 || j.type !== type || slug === null || f !== `${slug}.json` || !isObj(j.data) || !isObj(j.approved) || typeof j.approved.by !== 'string' || typeof j.approved.at !== 'string')
      throw new Error(`${file} is not a valid whisper page`);
    return { path: j.path as string, data: j.data, approved: j.approved };
  }).sort((a, b) => (a.path < b.path ? -1 : 1));
}
```

## Security notes for site owners

- The Site ID is not a secret. The preview key is a secret link: anyone who has it can see that one preview until it expires, so share it only with the people meant to review the page.
- The key is in the preview address a person opens, and nowhere else: the site asks SYLO for it in a header, and the bar sends it in a header. Do not run analytics, pixels or forms that record the page address on `/whisper-preview/*`.
- Previews are never cached, never static, never indexed, never framed, and send no referrer. Page text is drawn as text, never as HTML.
- A link SYLO sends is only ever used as a path on your own site (or an https review link); the host is never followed.
- The package stores nothing and has no key or secret to configure. Approved pages are plain files in your repo that you can review like any other change.

For the exact addresses, headers and replies, see [docs/protocol.md](docs/protocol.md).

## What the bar shows

A fixed bar across the top of the preview, above the site's own header. It is styled inline, so it does not depend on the site's CSS, and it stacks at phone width. It pushes the page down by its own height and moves any fixed or sticky header that is stuck to the top of the window down with it.

| State | Bar |
|---|---|
| Waiting, new page | `Preview, not live`. `New page: {label}`. "Only people with this link can see it. It is hidden from Google. Link expires {day month}." Button: Review in SYLO. |
| Waiting, change | `Change to: {label}`. "{n} changes from the live page. Hidden from Google. Link expires {day month}." Buttons: Show what changed (lists each change's label, Before and After), Review in SYLO. |
| Publishing | `Approved, publishing`. "Approved by {name} at {HH:MM}". The bar checks every 15 seconds while the tab is visible. |
| Failed | `Not published`. "Approved, but it could not be published". Button: Review in SYLO. |
| Live | The preview address sends the visitor to the live page. If the page goes live while it is open, the bar reads `This page is now live` with Open the live page. |

The bar has no approve or reject buttons. **Review in SYLO** opens the item in SYLO, where a signed-in person with the right to approve can approve it or ask for changes. If the draft is updated while the page is open, the bar says "This page has been updated." with a Reload button.

The bar asks the site's own `/api/whisper/status` every 15 seconds, with the key in the `X-Whisper-Key` header (never in the address); the site forwards it to SYLO in the same header. If SYLO has a short fault (429, 5xx, a timeout) that route answers `503`, and the bar keeps asking, waiting 30 then 60 seconds between tries and going back to 15 after a success. It stops only on a 404 or when the page is live.

A key that is the wrong shape, unknown, expired, used or cancelled, a SYLO fault, a page type the site has no template for, or a missing site ID all give the site's own 404 page. Nobody can tell which.

Previews are never cached, never static, never indexed, never framed, and send no referrer.

## Trying it here

```sh
npm install && npm run build && npm test
cd examples/demo && npm install && ./install-local.sh && npm run build   # installs the packed package into the demo
# in three shells, or in the background:
PORT=4187 DEMO_URL=http://localhost:3187 node examples/fake-sylo/server.mjs
cd examples/demo && WHISPER_SITE_ID=00000000-0000-4000-8000-000000000001 WHISPER_SOURCE=http://127.0.0.1:4187 npx next start -p 3187
DEMO_URL=http://localhost:3187 examples/check.sh
```

`fake-sylo` prints a preview address for each state. The demo installs the packed package (as npm would publish it) rather than a symlink, because a symlink gives the package its own copy of React.
