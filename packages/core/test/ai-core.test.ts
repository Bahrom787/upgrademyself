import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AI_PROVIDER_KINDS, PROVIDER_PRESETS } from '../src';
import { canonicalKind, connection, PROVIDERS } from '../src/ai-core';

const folder = join(__dirname, '../src/ai-core');
const read = (name: string): string =>
  readFileSync(join(folder, name), 'utf8').replaceAll('\r\n', '\n');

describe('the shared AI library', () => {
  it('is an unchanged copy: edits belong in Bahrom787/ai-code-editor, ai-core/', () => {
    const { files } = JSON.parse(read('MANIFEST.json')) as { files: Record<string, string> };
    expect(readdirSync(folder).sort()).toEqual([...Object.keys(files), 'MANIFEST.json'].sort());
    for (const [name, hash] of Object.entries(files)) {
      expect(createHash('sha256').update(read(name)).digest('hex'), name).toBe(hash);
    }
  });

  it('knows every kind of provider this app saves, at the address it offers', () => {
    for (const kind of AI_PROVIDER_KINDS) {
      const { baseUrl, needsKey } = PROVIDER_PRESETS[kind];
      expect(connection({ kind, base_url: baseUrl }).base_url, kind).toBe(baseUrl);
      expect(PROVIDERS[canonicalKind(kind)].key === 'required', kind).toBe(needsKey);
    }
  });
});
