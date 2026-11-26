import { isValidKey } from './safe.js';
import type { Approval, Preview, PreviewChange, PreviewStatus, PreviewStatusReply, Whisper } from './types.js';

const TIMEOUT_MS = 10_000;
const STATUSES: PreviewStatus[] = ['waiting', 'publishing', 'live', 'failed'];
const SITE_ID = /^[A-Za-z0-9-]{1,64}$/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string';

/** SYLO could not be asked or did not give a usable answer (429, 5xx, a timeout, rubbish): worth trying again shortly. */
export const UNAVAILABLE = 'unavailable' as const;
export type Unavailable = typeof UNAVAILABLE;

function previewUrl(whisper: Whisper, key: string, suffix = ''): string | null {
  if (!SITE_ID.test(whisper.siteId) || !isValidKey(key)) return null;
  try {
    new URL(whisper.source);
  } catch {
    return null;
  }
  return `${whisper.source}/api/whisper/v1/sites/${whisper.siteId}/preview${suffix}`;
}

/**
 * One request to SYLO, the key in the X-Whisper-Key header and never in the address.
 * The body for a 200, null for a 404, UNAVAILABLE for anything else (including a timeout).
 */
async function get(url: string, key: string): Promise<unknown | Unavailable> {
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      redirect: 'manual',
      headers: { Accept: 'application/json', 'X-Whisper-Key': key },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 404) return null;
    if (res.status !== 200) {
      if (res.status !== 429) console.error(`[whisper] SYLO answered ${res.status} for key ${key.slice(0, 6)}`);
      return UNAVAILABLE;
    }
    return await res.json();
  } catch {
    console.error(`[whisper] could not reach SYLO for key ${key.slice(0, 6)}`);
    return UNAVAILABLE;
  }
}

function parseApproval(v: unknown): Approval | null | undefined {
  if (v === null) return null;
  if (isObject(v) && str(v.by) && str(v.at)) return { by: v.by, at: v.at };
  return undefined; // malformed
}

function parseChanges(v: unknown): PreviewChange[] | null {
  if (!Array.isArray(v)) return null;
  const out: PreviewChange[] = [];
  for (const c of v) {
    if (!isObject(c) || !str(c.label) || !str(c.before) || !str(c.after)) return null;
    out.push({ label: c.label, before: c.before, after: c.after });
  }
  return out;
}

export function parsePreview(body: unknown): Preview | null {
  if (!isObject(body) || !isObject(body.preview)) return null;
  const p = body.preview;
  const approved = parseApproval(p.approved);
  const changes = parseChanges(p.changes ?? []);
  if (
    !str(p.id) ||
    (p.kind !== 'new_page' && p.kind !== 'change') ||
    !str(p.type) ||
    !str(p.path) ||
    !str(p.label) ||
    !STATUSES.includes(p.status as PreviewStatus) ||
    typeof p.version !== 'number' ||
    !str(p.expiresAt) ||
    approved === undefined ||
    changes === null ||
    !(p.liveUrl === null || str(p.liveUrl)) ||
    !(p.reviewUrl === null || p.reviewUrl === undefined || str(p.reviewUrl)) ||
    !(p.data === null || p.data === undefined || isObject(p.data))
  )
    return null;
  return {
    id: p.id,
    kind: p.kind,
    type: p.type,
    path: p.path,
    label: p.label,
    status: p.status as PreviewStatus,
    version: p.version,
    expiresAt: p.expiresAt,
    reviewUrl: (p.reviewUrl as string | null | undefined) ?? null,
    data: (p.data as Record<string, unknown> | null | undefined) ?? null,
    changes,
    approved,
    liveUrl: p.liveUrl as string | null,
  };
}

export function parseStatus(body: unknown): PreviewStatusReply | null {
  if (!isObject(body)) return null;
  const approved = parseApproval(body.approved ?? null);
  if (
    !STATUSES.includes(body.status as PreviewStatus) ||
    typeof body.version !== 'number' ||
    approved === undefined ||
    !(body.liveUrl === null || body.liveUrl === undefined || str(body.liveUrl))
  )
    return null;
  return { status: body.status as PreviewStatus, version: body.version, approved, liveUrl: (body.liveUrl as string | null | undefined) ?? null };
}

/** The preview; null when SYLO says not found (or the key or site ID is the wrong shape); UNAVAILABLE for a SYLO fault. */
export async function fetchPreview(whisper: Whisper, key: string): Promise<Preview | null | Unavailable> {
  const url = previewUrl(whisper, key);
  if (!url) return null;
  const body = await get(url, key);
  if (body === UNAVAILABLE || body === null) return body;
  return parsePreview(body) ?? UNAVAILABLE;
}

export async function fetchStatus(whisper: Whisper, key: string): Promise<PreviewStatusReply | null | Unavailable> {
  const url = previewUrl(whisper, key, '/status');
  if (!url) return null;
  const body = await get(url, key);
  if (body === UNAVAILABLE || body === null) return body;
  return parseStatus(body) ?? UNAVAILABLE;
}
