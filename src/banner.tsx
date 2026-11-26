'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { safeHttpsUrl, safeSiteTarget } from './safe.js';

export interface BannerProps {
  previewKey: string;
  kind: 'new_page' | 'change';
  label: string;
  status: 'waiting' | 'publishing' | 'live' | 'failed';
  version: number;
  expiresAt: string;
  reviewUrl: string | null;
  changes: { label: string; before: string; after: string }[];
  approved: { by: string; at: string } | null;
  liveUrl: string | null;
}

const POLL_MS = 15_000;
/** Waits after a failed check: 15 s, then 30 s, then 60 s. A success goes back to 15 s. */
const BACKOFF_MS = [15_000, 30_000, 60_000];

function parseDate(iso: string): Date | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "10 December", in the reader's time zone once the page is in the browser (UTC while rendering on the server). */
export function formatDay(iso: string, local: boolean): string {
  const d = parseDate(iso);
  return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: local ? undefined : 'UTC' }) : '';
}

/** "10:48" in 24-hour form. */
export function formatTime(iso: string, local: boolean): string {
  const d = parseDate(iso);
  return d ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: local ? undefined : 'UTC' }) : '';
}

const bar: CSSProperties = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  zIndex: 2147483000,
  background: '#0f1f3d',
  color: '#ffffff',
  fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  fontSize: 15,
  lineHeight: 1.4,
  padding: '10px 16px',
  boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
  boxSizing: 'border-box',
};
const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 16px', maxWidth: 1200, margin: '0 auto' };
const textBlock: CSSProperties = { flex: '1 1 280px', minWidth: 0 };
const heading: CSSProperties = { fontWeight: 700, fontSize: 16, margin: 0 };
const line: CSSProperties = { margin: '2px 0 0', color: '#cfd8ea', fontSize: 14 };
const buttonStyle: CSSProperties = {
  display: 'inline-block',
  background: '#ffffff',
  color: '#0f1f3d',
  border: '1px solid #ffffff',
  borderRadius: 6,
  padding: '8px 14px',
  fontSize: 14,
  fontWeight: 600,
  fontFamily: 'inherit',
  textDecoration: 'none',
  cursor: 'pointer',
  lineHeight: 1.2,
};
const ghostButton: CSSProperties = { ...buttonStyle, background: 'transparent', color: '#ffffff' };
const pillColours: Record<string, string> = { waiting: '#b45309', publishing: '#1d4ed8', failed: '#b91c1c', live: '#15803d' };

function Pill({ tone, children }: { tone: string; children: string }) {
  return (
    <span style={{ background: pillColours[tone], color: '#fff', borderRadius: 999, padding: '3px 10px', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>
      {children}
    </span>
  );
}

/**
 * The bar is fixed to the top of the window, above whatever the site's layout puts first (a header, a cookie bar).
 * To keep it from covering the page, the page is pushed down by the bar's height, and any fixed or sticky element
 * stuck to the top of the window (a site header) is moved down with it. Both are undone when the bar goes.
 */
function useMakeRoom(ref: { current: HTMLElement | null }) {
  useEffect(() => {
    const bar = ref.current;
    if (!bar) return;
    const moved = new Map<HTMLElement, string>();
    const body = document.body;
    const bodyPadding = body.style.paddingTop;
    const apply = () => {
      const h = bar.offsetHeight;
      body.style.paddingTop = `${h}px`;
      document.documentElement.style.setProperty('--whisper-bar-height', `${h}px`);
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('body > *, body > * > *, body > * > * > *'))) {
        if (el === bar || bar.contains(el)) continue;
        const known = moved.has(el);
        const cs = getComputedStyle(el);
        if ((cs.position === 'fixed' || cs.position === 'sticky') && (known || cs.top === '0px')) {
          if (!known) moved.set(el, el.style.top);
          el.style.top = `${h}px`;
        }
      }
    };
    apply();
    const later = setTimeout(apply, 400);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    observer?.observe(bar);
    window.addEventListener('load', apply);
    return () => {
      clearTimeout(later);
      observer?.disconnect();
      window.removeEventListener('load', apply);
      body.style.paddingTop = bodyPadding;
      document.documentElement.style.removeProperty('--whisper-bar-height');
      moved.forEach((top, el) => {
        el.style.top = top;
      });
    };
  }, [ref]);
}

export default function WhisperBanner(props: BannerProps) {
  const barRef = useRef<HTMLDivElement>(null);
  useMakeRoom(barRef);
  const [status, setStatus] = useState(props.status);
  const [approved, setApproved] = useState(props.approved);
  const [liveUrl, setLiveUrl] = useState(props.liveUrl);
  const [latest, setLatest] = useState(props.version);
  const [open, setOpen] = useState(false);
  const [local, setLocal] = useState(false); // false until in the browser, so server and browser agree on first paint

  useEffect(() => setLocal(true), []);

  useEffect(() => {
    if (props.status === 'live') return;
    let finished = false;
    let busy = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();

    const stop = () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
    };
    const schedule = () => {
      stop();
      if (!finished && document.visibilityState === 'visible') timer = setTimeout(() => void tick(), BACKOFF_MS[Math.min(failures, BACKOFF_MS.length - 1)] ?? POLL_MS);
    };
    // Only a 404 or "live" ends the checking. A fault (503, 5xx, no network) is tried again, a little later each time.
    const tick = async () => {
      if (finished || busy) return;
      busy = true;
      try {
        const slash = window.location.pathname.endsWith('/') ? '/' : '';
        const res = await fetch(`/api/whisper/status${slash}`, {
          cache: 'no-store',
          headers: { 'X-Whisper-Key': props.previewKey },
          signal: controller.signal,
        });
        if (res.status === 404) {
          finished = true;
          return;
        }
        if (!res.ok) {
          failures++;
          return;
        }
        const body = (await res.json()) as { status?: string; version?: number; approved?: { by: string; at: string } | null; liveUrl?: string | null };
        if (finished || !['waiting', 'publishing', 'live', 'failed'].includes(String(body.status))) {
          failures++;
          return;
        }
        failures = 0;
        setStatus(body.status as BannerProps['status']);
        if (typeof body.version === 'number') setLatest(body.version);
        if (body.approved && typeof body.approved.by === 'string' && typeof body.approved.at === 'string') setApproved(body.approved);
        setLiveUrl(typeof body.liveUrl === 'string' ? body.liveUrl : null);
        if (body.status === 'live') finished = true;
      } catch {
        failures++;
      } finally {
        busy = false;
        schedule();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void tick();
      else stop();
    };
    schedule();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      finished = true;
      stop();
      controller.abort();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [props.previewKey, props.status]);

  const review = safeHttpsUrl(props.reviewUrl);
  const reviewButton = review ? (
    <a href={review} target="_blank" rel="noopener noreferrer" style={buttonStyle}>
      Review in SYLO
    </a>
  ) : null;
  const live = safeSiteTarget(liveUrl);

  let pill: { tone: string; text: string };
  let title: string;
  let text: string;
  let actions: ReactNode = null;

  if (status === 'publishing') {
    pill = { tone: 'publishing', text: 'Approved, publishing' };
    title = `Approved by ${approved?.by ?? 'SYLO'}${approved ? ` at ${formatTime(approved.at, local)}` : ''}`;
    text = 'The site is being updated. This usually takes a few minutes; this bar updates by itself.';
  } else if (status === 'failed') {
    pill = { tone: 'failed', text: 'Not published' };
    title = 'Approved, but it could not be published';
    text = 'Nothing has changed on the live site. Open it in SYLO to see why.';
    actions = reviewButton;
  } else if (status === 'live') {
    pill = { tone: 'live', text: 'Live' };
    title = 'This page is now live';
    text = 'This preview link has stopped working for anyone else.';
    actions = live ? (
      <a href={live} style={buttonStyle}>
        Open the live page
      </a>
    ) : null;
  } else {
    const expires = formatDay(props.expiresAt, local);
    const expiry = expires ? ` Link expires ${expires}.` : '';
    pill = { tone: 'waiting', text: 'Preview, not live' };
    if (props.kind === 'change') {
      const n = props.changes.length;
      title = `Change to: ${props.label}`;
      text = `${n} ${n === 1 ? 'change' : 'changes'} from the live page. Hidden from Google.${expiry}`;
    } else {
      title = `New page: ${props.label}`;
      text = `Only people with this link can see it. It is hidden from Google.${expiry}`;
    }
    actions = (
      <>
        {props.kind === 'change' && props.changes.length > 0 ? (
          <button type="button" style={ghostButton} aria-expanded={open} aria-controls="whisper-changes" onClick={() => setOpen(!open)}>
            {open ? 'Hide what changed' : 'Show what changed'}
          </button>
        ) : null}
        {reviewButton}
      </>
    );
  }

  const updated = status === 'waiting' && latest > props.version;

  return (
    <div ref={barRef} role="region" aria-label="Whisper preview" style={bar} data-whisper-banner="">
      <div style={row}>
        <Pill tone={pill.tone}>{pill.text}</Pill>
        <div style={textBlock} aria-live="polite">
          <p style={heading}>{title}</p>
          <p style={line}>{text}</p>
          {updated ? (
            <p style={{ ...line, color: '#ffffff' }}>
              This page has been updated.{' '}
              <button type="button" style={{ ...ghostButton, padding: '3px 10px' }} onClick={() => window.location.reload()}>
                Reload
              </button>
            </p>
          ) : null}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{actions}</div>
      </div>
      {open && status === 'waiting' && props.changes.length > 0 ? (
        <div id="whisper-changes" style={{ maxWidth: 1200, margin: '10px auto 0', maxHeight: '50vh', overflow: 'auto', background: '#16294d', borderRadius: 8, padding: 12 }}>
          {props.changes.map((c, i) => (
            <div key={i} style={{ padding: '8px 0', borderTop: i ? '1px solid #2c4170' : 'none' }}>
              <div style={{ fontWeight: 700 }}>{c.label}</div>
              <div style={{ marginTop: 4 }}>
                <span style={{ color: '#9fb0d1', fontWeight: 600 }}>Before</span> <span style={{ whiteSpace: 'pre-wrap' }}>{c.before}</span>
              </div>
              <div style={{ marginTop: 2 }}>
                <span style={{ color: '#9fb0d1', fontWeight: 600 }}>After</span> <span style={{ whiteSpace: 'pre-wrap' }}>{c.after}</span>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
