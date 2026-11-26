import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { readWhisperPages } from '../src/content.js';

const good = (path: string) => ({ whisper: 1, type: 'location', path, data: { area: 'X' }, approved: { by: 'Jo', at: '2026-11-26T10:00:00Z' } });

function setup(files: Record<string, unknown>) {
  const dir = mkdtempSync(join(tmpdir(), 'whisper-'));
  mkdirSync(join(dir, 'location'));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, 'location', name), typeof body === 'string' ? body : JSON.stringify(body));
  return dir;
}

// The README's paste-in reader, taken from the README text itself and run as written.
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const snippet = /### Using the reader without this package[\s\S]*?```ts\n([\s\S]*?)```/.exec(readme)?.[1] ?? '';
type Reader = (dir: string) => { path: string }[];
async function readmeReader(): Promise<Reader> {
  const out = join(mkdtempSync(join(tmpdir(), 'whisper-readme-')), 'reader.mjs');
  writeFileSync(out, ts.transpileModule(snippet, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  const mod = await import(pathToFileURL(out).href);
  return (dir) => mod.readPages('location', dir);
}

const readers: [string, () => Promise<Reader>][] = [
  ['readWhisperPages', async () => (dir) => readWhisperPages({ dir, type: 'location' })],
  ["the README's paste-in reader", readmeReader],
];

it('the README has the paste-in reader', () => expect(snippet).toContain('export function readPages'));

describe.each(readers)('%s', (_name, make) => {
  it('reads good files, sorted by path', async () => {
    const dir = setup({ 'b-town.json': good('/b-town/'), 'a-town.json': good('/a-town/') });
    expect((await make())(dir).map((p) => p.path)).toEqual(['/a-town/', '/b-town/']);
  });
  it('treats a missing folder as empty', async () => {
    expect((await make())(join(tmpdir(), 'whisper-nothing-here'))).toEqual([]);
  });
  const bad: [string, unknown][] = [
    ['not JSON', '{nope'],
    ['not an object', '[]'],
    ['wrong version', { ...good('/x/'), whisper: 2 }],
    ['wrong type', { ...good('/x/'), type: 'service' }],
    ['missing path', { ...good('/x/'), path: undefined }],
    ['malformed path', { ...good('/x/'), path: '/X Y' }],
    ['path not matching the file name', good('/other/')],
    ['no data', { ...good('/x/'), data: undefined }],
    ['data an array', { ...good('/x/'), data: [] }],
    ['no approval', { ...good('/x/'), approved: undefined }],
    ['approval a string', { ...good('/x/'), approved: 'Jo' }],
  ];
  it.each(bad)('throws, naming the file: %s', async (_why, body) => {
    const dir = setup({ 'x.json': body });
    await expect((async () => (await make())(dir))()).rejects.toThrow(/x\.json/);
  });
});
