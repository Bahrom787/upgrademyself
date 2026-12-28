import { describe, expect, it } from 'vitest';
import {
  addCustomClass,
  appSettingsSchema,
  BUILT_IN_CLASSES,
  builtInClassId,
  checksumOf,
  completeQuest,
  createQuest,
  defaultSettings,
  deleteCustomClass,
  exportSnapshot,
  getSettings,
  importSnapshot,
  initializeProfile,
  MemoryStorage,
  parseSnapshot,
  PLAYER_ID,
  saveSettings,
  stableStringify,
  updateCharacter,
} from '../src';
import { freshProfile, questInput, T0 } from './helpers';

describe('profile', () => {
  it('initializes once and never overwrites existing data', async () => {
    const storage = new MemoryStorage();
    await initializeProfile(storage, T0);
    await updateCharacter(storage, { name: 'Bahrom' }, T0);
    await initializeProfile(storage, new Date(T0.getTime() + 1000));

    expect((await storage.get('characters', PLAYER_ID))?.name).toBe('Bahrom');
    expect(await storage.getAll('classes')).toHaveLength(BUILT_IN_CLASSES.length);
  });

  it('keeps the primary class among the chosen classes', async () => {
    const storage = await freshProfile();
    const dev = builtInClassId('Developer');
    const ml = builtInClassId('ML Engineer');

    const chosen = await updateCharacter(storage, { classIds: [dev, ml] }, T0);
    expect(chosen.primaryClassId).toBe(dev);

    const switched = await updateCharacter(storage, { primaryClassId: ml }, T0);
    expect(switched).toMatchObject({ primaryClassId: ml, classIds: [dev, ml] });

    const unknown = await updateCharacter(storage, { classIds: ['ghost', dev] }, T0);
    expect(unknown.classIds).toEqual([ml, dev]);
  });

  it('adds and removes custom classes, detaching quests', async () => {
    const storage = await freshProfile();
    const custom = await addCustomClass(storage, '  Robotics  ', T0);
    expect(custom).toMatchObject({ name: 'Robotics', builtIn: false });
    expect((await addCustomClass(storage, 'robotics', T0)).id).toBe(custom.id);

    await updateCharacter(storage, { classIds: [custom.id] }, T0);
    const quest = await createQuest(storage, questInput({ classId: custom.id }), T0);
    await deleteCustomClass(storage, custom.id, T0);

    expect(await storage.get('classes', custom.id)).toBeUndefined();
    expect(await storage.get('characters', PLAYER_ID)).toMatchObject({
      classIds: [],
      primaryClassId: null,
    });
    expect((await storage.get('quests', quest.id))?.classId).toBeNull();

    await deleteCustomClass(storage, builtInClassId('Scholar'), T0);
    expect(await storage.get('classes', builtInClassId('Scholar'))).toBeDefined();
  });
});

describe('settings', () => {
  it('returns defaults until something is saved, then persists patches', async () => {
    const storage = new MemoryStorage();
    expect((await getSettings(storage, T0)).language).toBe(defaultSettings(T0).language);
    const saved = await saveSettings(storage, { language: 'uz', themeId: 'shadow-purple' }, T0);
    expect(saved).toMatchObject({ language: 'uz', themeId: 'shadow-purple' });
    expect((await getSettings(storage)).themeId).toBe('shadow-purple');
  });

  it('applies function patches atomically, so rapid changes never clobber each other', async () => {
    const storage = new MemoryStorage();
    const hide = (id: string) =>
      saveSettings(
        storage,
        (current) => ({ sidebar: { ...current.sidebar, hidden: [...current.sidebar.hidden, id] } }),
        T0,
      );
    await Promise.all([hide('a'), hide('b'), hide('c')]);
    expect((await getSettings(storage)).sidebar.hidden).toEqual(['a', 'b', 'c']);

    const profile = await freshProfile();
    const pick = (name: string) =>
      updateCharacter(
        profile,
        (current) => ({ classIds: [...current.classIds, builtInClassId(name)] }),
        T0,
      );
    await Promise.all([pick('Developer'), pick('Scholar'), pick('Linguist')]);
    expect((await profile.get('characters', PLAYER_ID))?.classIds).toHaveLength(3);
  });

  it('rejects invalid values', async () => {
    const storage = new MemoryStorage();
    await expect(saveSettings(storage, { timeZone: 'Nowhere/Land' }, T0)).rejects.toThrow();
    await expect(
      saveSettings(
        storage,
        { progression: { xpBase: 0, xpExponent: 1, skillPointsPerLevel: 1 } },
        T0,
      ),
    ).rejects.toThrow();
  });
});

describe('backup', () => {
  async function populated() {
    const storage = await freshProfile();
    await updateCharacter(storage, { name: 'Bahrom' }, T0);
    const quest = await createQuest(storage, questInput(), T0);
    await createQuest(storage, questInput({ title: 'Second' }), T0);
    await completeQuest(storage, quest.id, T0);
    return storage;
  }

  it('round-trips all data through export → parse → import', async () => {
    const source = await populated();
    const snapshot = await exportSnapshot(source, T0);
    const parsed = await parseSnapshot(JSON.parse(JSON.stringify(snapshot)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.summary).toMatchObject({ quests: 2, xpTransactions: 1, characters: 1 });

    const target = await freshProfile();
    await createQuest(target, questInput({ title: 'Will be replaced' }), T0);
    await importSnapshot(target, parsed.snapshot);

    const again = await exportSnapshot(target, T0);
    expect(again.checksum).toBe(snapshot.checksum);
    expect(await target.get('characters', PLAYER_ID)).toMatchObject({
      name: 'Bahrom',
      totalXp: 80,
    });
  });

  it('detects tampering through the checksum', async () => {
    const snapshot = await exportSnapshot(await populated(), T0);
    const tampered = JSON.parse(JSON.stringify(snapshot));
    tampered.tables.characters[0].name = 'Someone else';
    expect(await parseSnapshot(tampered)).toMatchObject({ ok: false, error: 'checksum-mismatch' });
  });

  it('rejects foreign files, newer versions and malformed records', async () => {
    expect(await parseSnapshot('hello')).toMatchObject({ ok: false, error: 'not-a-snapshot' });
    expect(await parseSnapshot({ format: 'other' })).toMatchObject({ error: 'not-a-snapshot' });

    const snapshot = await exportSnapshot(await populated(), T0);
    expect(await parseSnapshot({ ...snapshot, schemaVersion: 999 })).toMatchObject({
      error: 'newer-version',
    });

    // A file that is internally consistent (valid checksum) but holds a malformed record.
    const broken = JSON.parse(JSON.stringify(snapshot));
    broken.tables.quests[0].xpReward = 'lots';
    broken.checksum = await checksumOf(broken.tables);
    expect(await parseSnapshot(broken)).toMatchObject({ ok: false, error: 'invalid-records' });

    const notRows = JSON.parse(JSON.stringify(snapshot));
    notRows.tables.quests = [null, 42];
    expect(await parseSnapshot(notRows)).toMatchObject({ ok: false, error: 'invalid-records' });
  });

  it('recomputes cached totals from the ledgers on import', async () => {
    const source = await populated();
    const character = await source.get('characters', PLAYER_ID);
    await source.put('characters', { ...character!, totalXp: 999_999, credits: 12345 });
    const parsed = await parseSnapshot(await exportSnapshot(source, T0));
    if (!parsed.ok) throw new Error('expected a valid snapshot');

    const target = new MemoryStorage();
    await importSnapshot(target, parsed.snapshot);
    expect(await target.get('characters', PLAYER_ID)).toMatchObject({ totalXp: 80, credits: 15 });
  });

  it('leaves existing data untouched when an import fails midway', async () => {
    const target = await populated();
    const before = await exportSnapshot(target, T0);
    const parsed = await parseSnapshot(before);
    if (!parsed.ok) throw new Error('expected a valid snapshot');
    const [first] = parsed.snapshot.tables.xpTransactions;
    parsed.snapshot.tables.xpTransactions.push({ ...first!, id: 'clone' }); // duplicate unique key

    await expect(importSnapshot(target, parsed.snapshot)).rejects.toThrow();
    expect((await exportSnapshot(target, T0)).checksum).toBe(before.checksum);
  });

  it('stableStringify ignores key order', () => {
    expect(stableStringify({ b: 1, a: [{ d: 1, c: 2 }] })).toBe(
      stableStringify({ a: [{ c: 2, d: 1 }], b: 1 }),
    );
  });
});

describe('sound settings are gone', () => {
  it('defaults have no sound, and settings saved by older versions with sound still load', async () => {
    const storage = new MemoryStorage();
    const saved = await saveSettings(storage, {}, T0);
    expect('sound' in saved).toBe(false);
    const legacy = appSettingsSchema.parse({ ...saved, sound: { enabled: true, volume: 0.4 } });
    expect('sound' in legacy).toBe(false);
  });
});
