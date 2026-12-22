import { z } from 'zod';
import {
  characterSchema,
  PLAYER_ID,
  SETTINGS_ID,
  type AppSettings,
  type Character,
  type CharacterClass,
} from './model';
import type { StorageAdapter } from './ports';
import { requireCharacter } from './progression/ledger';
import { defaultSettings } from './settings';
import { newId } from './time';

export const BUILT_IN_CLASSES = [
  'Scholar',
  'Developer',
  'Engineer',
  'ML Engineer',
  'AI Specialist',
  'Linguist',
  'Strategist',
  'Creator',
  'Researcher',
  'Martial Artist',
  'Entrepreneur',
  'Explorer',
  'Architect',
] as const;

export function builtInClassId(name: string): string {
  return `class-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

export const AVATAR_IDS = [
  'sigil-1',
  'sigil-2',
  'sigil-3',
  'sigil-4',
  'sigil-5',
  'sigil-6',
] as const;

/**
 * Creates the character, built-in classes and settings on first run.
 * Safe to call on every start: existing records are never overwritten.
 */
export async function initializeProfile(
  storage: StorageAdapter,
  now: Date,
): Promise<{ character: Character; settings: AppSettings }> {
  return storage.transaction(async (tx) => {
    const iso = now.toISOString();

    let settings = await tx.get('settings', SETTINGS_ID);
    if (!settings) {
      settings = defaultSettings(now);
      await tx.put('settings', settings);
    }

    const existingClasses = new Set((await tx.getAll('classes')).map((item) => item.id));
    for (const name of BUILT_IN_CLASSES) {
      const id = builtInClassId(name);
      if (!existingClasses.has(id)) {
        await tx.put('classes', { id, name, builtIn: true, createdAt: iso });
      }
    }

    let character = await tx.get('characters', PLAYER_ID);
    if (!character) {
      character = {
        id: PLAYER_ID,
        name: '',
        nickname: '',
        avatarId: AVATAR_IDS[0],
        title: '',
        primaryClassId: null,
        classIds: [],
        totalXp: 0,
        credits: 0,
        skillPointsSpent: 0,
        cosmetics: { titleId: null, frameId: null, accentId: null, specializationId: null },
        createdAt: iso,
        updatedAt: iso,
      };
      await tx.put('characters', character);
    }
    return { character, settings };
  });
}

export const characterPatchSchema = z
  .object({
    name: z.string().trim().max(60),
    nickname: z.string().trim().max(40),
    avatarId: z.string().max(40),
    title: z.string().trim().max(60),
    primaryClassId: z.string().nullable(),
    classIds: z.array(z.string()).max(32),
  })
  .partial();
export type CharacterPatch = z.infer<typeof characterPatchSchema>;

/** Updates the character. A function patch is computed from the stored value, atomically. */
export async function updateCharacter(
  storage: StorageAdapter,
  patch: CharacterPatch | ((current: Character) => CharacterPatch),
  now: Date,
): Promise<Character> {
  return storage.transaction(async (tx) => {
    const current = await requireCharacter(tx);
    const clean = characterPatchSchema.parse(typeof patch === 'function' ? patch(current) : patch);
    const known = new Set((await tx.getAll('classes')).map((item) => item.id));
    const merged = { ...current, ...clean };

    const classIds = [...new Set(merged.classIds)].filter((id) => known.has(id));
    let primaryClassId = merged.primaryClassId;
    if (primaryClassId && !known.has(primaryClassId)) primaryClassId = null;
    // The primary class is always one of the chosen classes.
    if (primaryClassId && !classIds.includes(primaryClassId)) classIds.unshift(primaryClassId);
    if (!primaryClassId && classIds.length > 0) primaryClassId = classIds[0] ?? null;

    const next = characterSchema.parse({
      ...merged,
      classIds,
      primaryClassId,
      updatedAt: now.toISOString(),
    });
    await tx.put('characters', next);
    return next;
  });
}

export async function addCustomClass(
  storage: StorageAdapter,
  name: string,
  now: Date,
): Promise<CharacterClass> {
  const clean = z.string().trim().min(1).max(40).parse(name);
  return storage.transaction(async (tx) => {
    const classes = await tx.getAll('classes');
    const clash = classes.find((item) => item.name.toLowerCase() === clean.toLowerCase());
    if (clash) return clash;
    const created: CharacterClass = {
      id: `class-custom-${newId()}`,
      name: clean,
      builtIn: false,
      createdAt: now.toISOString(),
    };
    await tx.put('classes', created);
    return created;
  });
}

/** Removes a custom class and detaches it from the character and from quests. XP history stays. */
export async function deleteCustomClass(
  storage: StorageAdapter,
  classId: string,
  now: Date,
): Promise<void> {
  await storage.transaction(async (tx) => {
    const target = await tx.get('classes', classId);
    if (!target || target.builtIn) return;
    await tx.delete('classes', classId);

    const character = await requireCharacter(tx);
    const classIds = character.classIds.filter((id) => id !== classId);
    await tx.put('characters', {
      ...character,
      classIds,
      primaryClassId:
        character.primaryClassId === classId ? (classIds[0] ?? null) : character.primaryClassId,
      updatedAt: now.toISOString(),
    });

    for (const quest of await tx.getAll('quests')) {
      if (quest.classId === classId) {
        await tx.put('quests', { ...quest, classId: null, updatedAt: now.toISOString() });
      }
    }
  });
}
