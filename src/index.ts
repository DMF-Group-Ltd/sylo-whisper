import type { Whisper, WhisperOptions } from './types.js';

export type { Template, Whisper, WhisperOptions, Preview, PreviewStatus, PreviewChange, Approval } from './types.js';
export { isValidKey, KEY_PATTERN } from './safe.js';
export { VERSION } from './version.js';

export const DEFAULT_SOURCE = 'https://app.leadsylo.com';

/** Add this to the site's robots.txt disallow list. */
export const WHISPER_ROBOTS_DISALLOW = '/whisper-preview/';

export function defineWhisper(options: WhisperOptions): Whisper {
  const source = (options.source && options.source.trim() ? options.source.trim() : DEFAULT_SOURCE).replace(/\/+$/, '');
  return { siteId: options.siteId ?? '', source, templates: options.templates };
}
