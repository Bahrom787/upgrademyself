/**
 * Skill Engine: create, edit, connect and delete skills.
 * Progress is never stored here — it is derived from the XP ledger (see progress.ts).
 */
import { z } from 'zod';
import {
  skillInputSchema,
  skillSchema,
  type Language,
  type Skill,
  type SkillInput,
} from '../model';
import type { StorageAdapter } from '../ports';
import { newId } from '../time';
import { catalogEntries, type SkillCategoryId } from './catalog';

export class SkillNotFoundError extends Error {
  constructor(id: string) {
    super(`Skill ${id} not found`);
    this.name = 'SkillNotFoundError';
  }
}

export class SkillCycleError extends Error {
  constructor(readonly relation: 'parent' | 'prerequisite') {
    super(`This ${relation} link would create a cycle`);
    this.name = 'SkillCycleError';
  }
}

/** True when `target` can be reached from `start` by following `next`. */
function reaches(
  start: string,
  target: string,
  next: (id: string) => readonly string[],
  seen = new Set<string>(),
): boolean {
  if (start === target) return true;
  if (seen.has(start)) return false;
  seen.add(start);
  return next(start).some((id) => reaches(id, target, next, seen));
}

/** Drops references to unknown skills and rejects links that would form a loop. */
function normalizeLinks(candidate: Skill, others: readonly Skill[]): Skill {
  const byId = new Map(others.map((skill) => [skill.id, skill]));
  const prerequisiteIds = [...new Set(candidate.prerequisiteIds)].filter(
    (id) => id !== candidate.id && byId.has(id),
  );
  const parentId = candidate.parentId && byId.has(candidate.parentId) ? candidate.parentId : null;

  const prerequisitesOf = (id: string): readonly string[] => byId.get(id)?.prerequisiteIds ?? [];
  if (prerequisiteIds.some((id) => reaches(id, candidate.id, prerequisitesOf))) {
    throw new SkillCycleError('prerequisite');
  }
  const parentOf = (id: string): readonly string[] => {
    const parent = byId.get(id)?.parentId;
    return parent ? [parent] : [];
  };
  if (parentId && reaches(parentId, candidate.id, parentOf)) throw new SkillCycleError('parent');

  return { ...candidate, prerequisiteIds, parentId };
}

export async function createSkill(
  storage: StorageAdapter,
  input: SkillInput,
  now: Date,
): Promise<Skill> {
  const clean = skillInputSchema.parse(input);
  return storage.transaction(async (tx) => {
    const iso = now.toISOString();
    const skill = normalizeLinks(
      skillSchema.parse({ ...clean, id: newId(), createdAt: iso, updatedAt: iso }),
      await tx.getAll('skills'),
    );
    await tx.put('skills', skill);
    return skill;
  });
}

export async function updateSkill(
  storage: StorageAdapter,
  id: string,
  patch: Partial<SkillInput> | ((current: Skill) => Partial<SkillInput>),
  now: Date,
): Promise<Skill> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('skills', id);
    if (!current) throw new SkillNotFoundError(id);
    const changes = skillInputSchema
      .partial()
      .parse(typeof patch === 'function' ? patch(current) : patch);
    const others = (await tx.getAll('skills')).filter((skill) => skill.id !== id);
    const next = normalizeLinks(
      skillSchema.parse({ ...current, ...changes, updatedAt: now.toISOString() }),
      others,
    );
    await tx.put('skills', next);
    return next;
  });
}

const positionsSchema = z.record(
  z.string(),
  z.object({ x: z.number().finite(), y: z.number().finite() }),
);

/** Saves new map positions for several skills at once. Unknown ids are ignored. */
export async function moveSkills(
  storage: StorageAdapter,
  positions: Record<string, { x: number; y: number }>,
  now: Date,
): Promise<void> {
  const clean = positionsSchema.parse(positions);
  await storage.transaction(async (tx) => {
    for (const [id, position] of Object.entries(clean)) {
      const skill = await tx.get('skills', id);
      if (skill) await tx.put('skills', { ...skill, position, updatedAt: now.toISOString() });
    }
  });
}

/**
 * Deletes a skill and every link to it: prerequisites and parents of other skills, and
 * quests. XP already earned stays in the ledger and in the character's totals.
 */
export async function deleteSkill(storage: StorageAdapter, id: string, now: Date): Promise<void> {
  await storage.transaction(async (tx) => {
    const iso = now.toISOString();
    await tx.delete('skills', id);
    for (const skill of await tx.getAll('skills')) {
      if (skill.parentId === id || skill.prerequisiteIds.includes(id)) {
        await tx.put('skills', {
          ...skill,
          parentId: skill.parentId === id ? null : skill.parentId,
          prerequisiteIds: skill.prerequisiteIds.filter((item) => item !== id),
          updatedAt: iso,
        });
      }
    }
    for (const quest of await tx.getAll('quests')) {
      if ((quest.skillIds ?? []).includes(id)) {
        await tx.put('quests', {
          ...quest,
          skillIds: quest.skillIds.filter((item) => item !== id),
          updatedAt: iso,
        });
      }
    }
  });
}

/**
 * Adds the starter catalogue for the chosen categories. Existing skills are never
 * overwritten, so it is safe to run again. Returns how many skills were added.
 */
export async function addStarterSkills(
  storage: StorageAdapter,
  categories: readonly SkillCategoryId[],
  language: Language,
  now: Date,
): Promise<number> {
  return storage.transaction(async (tx) => {
    const iso = now.toISOString();
    const existing = await tx.getAll('skills');
    const known = new Set(existing.map((skill) => skill.id));
    // Place the new block below whatever is already on the map.
    const offsetY =
      existing.length === 0 ? 0 : Math.max(...existing.map((skill) => skill.position.y)) + 200;

    const entries = catalogEntries(categories, language).filter((entry) => !known.has(entry.id));
    const added = new Set(entries.map((entry) => entry.id));
    const top = entries.length === 0 ? 0 : Math.min(...entries.map((entry) => entry.position.y));

    for (const entry of entries) {
      await tx.put('skills', {
        id: entry.id,
        name: entry.name,
        description: '',
        category: entry.category,
        parentId: null,
        prerequisiteIds: entry.prerequisiteIds.filter((id) => known.has(id) || added.has(id)),
        classId: null,
        position: { x: entry.position.x, y: entry.position.y - top + offsetY },
        createdAt: iso,
        updatedAt: iso,
      });
    }
    return entries.length;
  });
}

// ── Sharing a tree ───────────────────────────────────────────────────────────

export const SKILL_TREE_FORMAT = 'system-skill-tree';

export interface SkillTreeFile {
  format: typeof SKILL_TREE_FORMAT;
  version: 1;
  skills: Skill[];
}

export async function exportSkillTree(storage: StorageAdapter): Promise<SkillTreeFile> {
  const skills = (await storage.getAll('skills')).sort((a, b) => a.id.localeCompare(b.id));
  return { format: SKILL_TREE_FORMAT, version: 1, skills };
}

const skillTreeFileSchema = z.object({
  format: z.literal(SKILL_TREE_FORMAT),
  version: z.literal(1),
  skills: z.array(skillSchema).max(2000),
});

/**
 * Imports skills from an untrusted file. Skills with ids that already exist are skipped;
 * links that would point nowhere or form a loop are dropped. Class links are not imported.
 */
export async function importSkillTree(
  storage: StorageAdapter,
  raw: unknown,
  now: Date,
): Promise<{ added: number; skipped: number } | null> {
  const parsed = skillTreeFileSchema.safeParse(raw);
  if (!parsed.success) return null;
  return storage.transaction(async (tx) => {
    const iso = now.toISOString();
    const existing = await tx.getAll('skills');
    const known = new Set(existing.map((skill) => skill.id));
    const incoming = parsed.data.skills.filter((skill) => !known.has(skill.id));
    const accepted: Skill[] = [];

    for (const skill of incoming) {
      const stripped: Skill = { ...skill, classId: null, createdAt: iso, updatedAt: iso };
      const peers = [...existing, ...incoming.filter((item) => item.id !== skill.id)];
      try {
        accepted.push(normalizeLinks(stripped, peers));
      } catch {
        accepted.push({ ...stripped, parentId: null, prerequisiteIds: [] });
      }
    }
    for (const skill of accepted) await tx.put('skills', skill);
    return { added: accepted.length, skipped: parsed.data.skills.length - accepted.length };
  });
}
