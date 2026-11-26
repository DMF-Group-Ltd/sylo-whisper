import type { ReactNode } from 'react';

/** Draws one page. The second argument carries the page's own address, which the data does not hold. */
export type Template = (data: Record<string, unknown>, page: { path: string }) => ReactNode;

export interface WhisperOptions {
  /** The site ID SYLO issued. Not a secret. */
  siteId: string;
  /** SYLO's address. Defaults to https://app.leadsylo.com. */
  source?: string;
  /** Page type to the site's own template. */
  templates: Record<string, Template>;
}

export interface Whisper {
  siteId: string;
  source: string;
  templates: Record<string, Template>;
}

export type PreviewStatus = 'waiting' | 'publishing' | 'live' | 'failed';

export interface PreviewChange {
  label: string;
  before: string;
  after: string;
}

export interface Approval {
  by: string;
  at: string;
}

export interface Preview {
  id: string;
  kind: 'new_page' | 'change';
  type: string;
  path: string;
  label: string;
  status: PreviewStatus;
  version: number;
  expiresAt: string;
  reviewUrl: string | null;
  data: Record<string, unknown> | null;
  changes: PreviewChange[];
  approved: Approval | null;
  liveUrl: string | null;
}

export interface PreviewStatusReply {
  status: PreviewStatus;
  version: number;
  approved: Approval | null;
  liveUrl: string | null;
}
