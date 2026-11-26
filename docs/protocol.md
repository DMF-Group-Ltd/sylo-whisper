# Whisper for Node: how a site talks to SYLO

This page describes the addresses, headers and replies that `sylo-whisper` uses. You do not need it to use the package; it is here for site developers who want to know exactly what passes between their site and SYLO.

## Names

- **Site ID:** a UUID SYLO gives each connected site. Not a secret. The site holds it in `WHISPER_SITE_ID`.
- **Source:** SYLO's address. Default `https://app.leadsylo.com`; the site may override it with `WHISPER_SOURCE` (for local work).
- **Key:** 32 random bytes from a secure generator, written as base64url without padding: exactly 43 characters matching `^[A-Za-z0-9_-]{43}$`. The key appears only in the preview address.
- **Preview address on the site:** `/whisper-preview/<key>` (with the site's trailing-slash setting).

## What the site asks SYLO

Server to server, from the site's own server. No cookies. **The key travels in the request header `X-Whisper-Key`, never in the address**, so it is not written to an access log. Every reply carries `Cache-Control: no-store`.

### `GET {source}/api/whisper/v1/sites/{siteId}/preview` with header `X-Whisper-Key: {key}`

`200`:

```json
{
  "preview": {
    "id": "uuid",
    "kind": "new_page",
    "type": "location",
    "path": "/tree-surgeon-altrincham/",
    "label": "Tree surgeon in Altrincham",
    "status": "waiting",
    "version": 3,
    "expiresAt": "2026-12-10T11:00:00.000Z",
    "reviewUrl": "https://app.leadsylo.com/...",
    "data": { },
    "changes": [],
    "approved": null,
    "liveUrl": null
  }
}
```

- `kind`: `new_page` or `change`.
- `type`: which of the site's templates draws it. First version: `location`.
- `status`: `waiting` (not yet approved), `publishing` (approved; being added to the site), `live`, `failed` (approved but could not be published).
- `data`: the template's own data, plain JSON. Present for `waiting`, `publishing` and `failed`. Absent (`null`) for `live`.
- `changes`: for `kind: "change"` only, a list of `{ "label": "Page title", "before": "...", "after": "..." }` in reading order. Empty otherwise.
- `approved`: `null`, or `{ "by": "Jo Smith", "at": "2026-11-26T10:48:00.000Z" }` once approved.
- `liveUrl`: the page's path on the site once `status` is `live`, else `null`.
- `reviewUrl`: where **Review in SYLO** goes. Sign-in is required there.
- A `live` preview answers for a limited time after going live, then `404`.

Anything else is `404 { "error": "not_found" }`, with no difference between an unknown site, a missing, malformed, unknown, expired or cancelled key, or a preview withdrawn. `429 { "error": "slow_down" }` when limited. `5xx` on a fault. A site treats `429` and `5xx` as "try again shortly", not as "not found".

`liveUrl` is always a path on the site (`/tree-surgeon-altrincham/`), never a full address.

### `GET {source}/api/whisper/v1/sites/{siteId}/preview/status` with header `X-Whisper-Key: {key}`

`200 { "status": "waiting", "version": 3, "approved": null, "liveUrl": null }`, same meanings. Same `404` and `429`.

## What SYLO asks the site

### `GET {site}/api/whisper/health`

`200 { "whisper": "node", "version": "0.2.0", "siteId": "<WHISPER_SITE_ID>", "types": ["location"] }`. SYLO uses it to test the connection: `siteId` is the site's ID and `types` lists the templates the site has.

## The content file for an approved page

SYLO adds each approved page to the site's repo as a file. Path in the repo: `{contentDir}/{type}/{slug}.json`, where `contentDir` is `content/whisper` unless the site says otherwise and `slug` is the page's path without its slashes (one segment in the first version).

```json
{
  "whisper": 1,
  "type": "location",
  "path": "/tree-surgeon-altrincham/",
  "data": { },
  "approved": { "by": "Jo Smith", "at": "2026-11-26T10:48:00.000Z" }
}
```

Written with two-space indentation and a final newline, keys in the order above, so a later change makes a small diff. `data` is exactly what the preview showed at the approved version.

## Rules for content

`data` is plain JSON: strings, numbers, booleans, arrays and objects. The site draws it with its own template and treats every string as text. No HTML is sent, and none may be drawn as HTML by the site.

## The key on the site itself

The key is in the preview address a person opens, which is unavoidable. Nothing else may carry it:
- The banner asks the site's own `/api/whisper/status` with the key in the `X-Whisper-Key` header, not in the address.
- A site should not run its own analytics, pixels or forms that record the page address on `/whisper-preview/*`. SYLO's own tracking removes the key from any `/whisper-preview/<key>` address before storing it.
