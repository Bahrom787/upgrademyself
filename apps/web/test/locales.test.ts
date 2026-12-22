import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../src/i18n/locales/en.json';
import ru from '../src/i18n/locales/ru.json';
import uz from '../src/i18n/locales/uz.json';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') result[path] = value;
    else Object.assign(result, flatten(value, path));
  }
  return result;
}

/** Plural suffixes differ per language, so compare keys without them. */
const base = (key: string): string => key.replace(/_(zero|one|two|few|many|other)$/, '');
const baseKeys = (tree: Tree): string[] =>
  [...new Set(Object.keys(flatten(tree)).map(base))].sort();

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('locales', () => {
  it('ru, en and uz define the same keys', () => {
    expect(baseKeys(en)).toEqual(baseKeys(ru));
    expect(baseKeys(uz)).toEqual(baseKeys(ru));
  });

  it('has no empty strings', () => {
    for (const tree of [ru, en, uz]) {
      for (const [key, value] of Object.entries(flatten(tree))) {
        expect(value.trim(), key).not.toBe('');
      }
    }
  });

  it('keeps interpolation variables consistent across languages', () => {
    const variables = (text: string): string[] =>
      [...text.matchAll(/{{(\w+)}}/g)].map((m) => m[1]!).sort();
    const reference = flatten(ru);
    for (const tree of [en, uz]) {
      for (const [key, value] of Object.entries(flatten(tree))) {
        const twin = reference[key] ?? reference[`${base(key)}_other`];
        if (twin) expect(variables(value), key).toEqual(variables(twin));
      }
    }
  });

  it('defines every static key used in the source', () => {
    const known = new Set(baseKeys(ru));
    const used = new Set<string>();
    for (const file of sourceFiles(join(__dirname, '../src'))) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/'((?:[a-z][A-Za-z]*\.)+[A-Za-z0-9_-]+)'/g)) {
        const key = match[1]!;
        const root = key.split('.')[0]!;
        if (Object.hasOwn(ru, root)) used.add(key);
      }
    }
    const missing = [...used].filter((key) => !known.has(key));
    expect(missing).toEqual([]);
    expect(used.size).toBeGreaterThan(100);
  });
});
