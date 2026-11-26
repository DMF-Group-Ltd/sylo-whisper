import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export interface WhisperPage<T = Record<string, unknown>> {
  path: string;
  data: T;
  approved: { by: string; at: string };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const PATH = /^\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/;

/**
 * Reads the approved pages of one type at build time: {dir}/{type}/*.json.
 * A missing folder is an empty list. A bad file throws, naming the file, so the build fails.
 */
export function readWhisperPages<T = Record<string, unknown>>(opts: { dir?: string; type: string }): WhisperPage<T>[] {
  const { dir = 'content/whisper', type } = opts;
  if (!/^[a-z0-9-]+$/.test(type)) throw new Error(`whisper: "${type}" is not a valid page type.`);
  const folder = resolve(process.cwd(), dir, type);
  if (!existsSync(folder)) return [];
  const pages: WhisperPage<T>[] = [];
  for (const name of readdirSync(folder).filter((n) => n.endsWith('.json')).sort()) {
    const file = `${dir}/${type}/${name}`;
    const fail = (why: string): never => {
      throw new Error(`whisper: ${file} ${why}.`);
    };
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(join(folder, name), 'utf8'));
    } catch {
      return fail('is not valid JSON');
    }
    if (!isObject(json)) return fail('is not a JSON object');
    if (json.whisper !== 1) fail('has no "whisper": 1');
    if (json.type !== type) fail(`has type ${JSON.stringify(json.type)}, expected "${type}"`);
    const path = json.path;
    if (typeof path !== 'string' || !PATH.test(path)) fail('has a missing or malformed "path"');
    if (`${String(path).slice(1, -1)}.json` !== name) fail(`has path "${String(path)}", which does not match the file name`);
    if (!isObject(json.data)) fail('has no "data" object');
    const approved = json.approved;
    if (!isObject(approved) || typeof approved.by !== 'string' || typeof approved.at !== 'string') fail('has no "approved" record');
    pages.push({ path: path as string, data: json.data as T, approved: approved as WhisperPage['approved'] });
  }
  return pages.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
