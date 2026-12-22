/**
 * Starter skill catalogue. It is only added when the user asks for it, and every skill
 * can then be renamed, rewired or deleted.
 */
import type { Language } from '../model';

export const SKILL_CATEGORIES = ['programming', 'education', 'karate', 'personal'] as const;
export type SkillCategoryId = (typeof SKILL_CATEGORIES)[number];

interface CatalogSkill {
  key: string;
  /** One name for every language, or [en, ru, uz]. */
  name: string | readonly [string, string, string];
  requires?: readonly string[];
}

const CATALOG: Readonly<Record<SkillCategoryId, readonly CatalogSkill[]>> = {
  programming: [
    { key: 'html', name: 'HTML' },
    { key: 'css', name: 'CSS', requires: ['html'] },
    { key: 'javascript', name: 'JavaScript', requires: ['css'] },
    { key: 'typescript', name: 'TypeScript', requires: ['javascript'] },
    { key: 'react', name: 'React', requires: ['javascript'] },
    { key: 'nodejs', name: 'Node.js', requires: ['javascript'] },
    { key: 'python', name: 'Python' },
    { key: 'git', name: 'Git' },
    { key: 'github', name: 'GitHub', requires: ['git'] },
    { key: 'sql', name: 'SQL' },
    { key: 'frontend', name: 'Frontend', requires: ['react'] },
    { key: 'backend', name: 'Backend', requires: ['nodejs', 'sql'] },
    { key: 'fullstack', name: 'Full-Stack', requires: ['frontend', 'backend'] },
    { key: 'devops', name: 'DevOps', requires: ['git', 'backend'] },
    { key: 'algorithms', name: ['Algorithms', 'Алгоритмы', 'Algoritmlar'] },
    {
      key: 'data-structures',
      name: ['Data structures', 'Структуры данных', 'Maʼlumotlar tuzilmalari'],
    },
    {
      key: 'architecture',
      name: ['Software architecture', 'Архитектура ПО', 'Dasturiy taʼminot arxitekturasi'],
      requires: ['backend'],
    },
    { key: 'machine-learning', name: 'Machine Learning', requires: ['python'] },
    { key: 'deep-learning', name: 'Deep Learning', requires: ['machine-learning'] },
    { key: 'ai', name: 'Artificial Intelligence', requires: ['deep-learning'] },
    { key: 'data-science', name: 'Data Science', requires: ['python', 'sql'] },
    { key: 'cybersecurity', name: ['Cybersecurity', 'Кибербезопасность', 'Kiberxavfsizlik'] },
  ],
  education: [
    { key: 'mathematics', name: ['Mathematics', 'Математика', 'Matematika'] },
    { key: 'algebra', name: ['Algebra', 'Алгебра', 'Algebra'], requires: ['mathematics'] },
    { key: 'geometry', name: ['Geometry', 'Геометрия', 'Geometriya'], requires: ['mathematics'] },
    { key: 'physics', name: ['Physics', 'Физика', 'Fizika'], requires: ['algebra'] },
    { key: 'sat-math', name: 'SAT Math', requires: ['algebra', 'geometry'] },
    { key: 'english', name: ['English', 'Английский язык', 'Ingliz tili'] },
    { key: 'sat-rw', name: 'SAT Reading and Writing', requires: ['english'] },
    { key: 'ielts-reading', name: 'IELTS Reading', requires: ['english'] },
    { key: 'ielts-writing', name: 'IELTS Writing', requires: ['english'] },
    { key: 'ielts-listening', name: 'IELTS Listening', requires: ['english'] },
    { key: 'ielts-speaking', name: 'IELTS Speaking', requires: ['english'] },
    { key: 'chinese', name: ['Chinese', 'Китайский язык', 'Xitoy tili'] },
  ],
  karate: [
    { key: 'shotokan', name: 'Shotokan' },
    { key: 'kyokushinkai', name: 'Kyokushinkai' },
    { key: 'kata', name: ['Kata', 'Ката', 'Kata'] },
    { key: 'bunkai', name: ['Bunkai', 'Бункай', 'Bunkay'], requires: ['kata'] },
    { key: 'karate-history', name: ['History', 'История', 'Tarix'] },
    { key: 'karate-terminology', name: ['Terminology', 'Терминология', 'Terminologiya'] },
    {
      key: 'coached-technique',
      name: [
        'Technique with a coach',
        'Техника под руководством тренера',
        'Murabbiy bilan texnika',
      ],
    },
  ],
  personal: [
    { key: 'reading', name: ['Reading', 'Чтение', 'Oʻqish'] },
    { key: 'planning', name: ['Planning', 'Планирование', 'Rejalashtirish'] },
    { key: 'communication', name: ['Communication', 'Коммуникация', 'Muloqot'] },
    {
      key: 'public-speaking',
      name: ['Public speaking', 'Публичные выступления', 'Notiqlik'],
      requires: ['communication'],
    },
    {
      key: 'self-organization',
      name: ['Self-organization', 'Самоорганизация', 'Oʻz-oʻzini tashkil etish'],
      requires: ['planning'],
    },
    { key: 'creativity', name: ['Creativity', 'Творчество', 'Ijodkorlik'] },
    {
      key: 'financial-literacy',
      name: ['Financial literacy', 'Финансовая грамотность', 'Moliyaviy savodxonlik'],
    },
    {
      key: 'critical-thinking',
      name: ['Critical thinking', 'Критическое мышление', 'Tanqidiy fikrlash'],
    },
    {
      key: 'research',
      name: ['Research skills', 'Исследовательские навыки', 'Tadqiqot koʻnikmalari'],
      requires: ['critical-thinking', 'reading'],
    },
  ],
};

const LANGUAGE_INDEX: Record<Language, number> = { en: 0, ru: 1, uz: 2 };
const COLUMN_WIDTH = 240;
const ROW_HEIGHT = 96;
const BLOCK_GAP = 120;
const BLOCKS_PER_ROW = 2;

export function catalogSkillId(key: string): string {
  return `skill-seed-${key}`;
}

export interface CatalogEntry {
  id: string;
  name: string;
  category: SkillCategoryId;
  prerequisiteIds: string[];
  position: { x: number; y: number };
}

/**
 * Lays the catalogue out as blocks, two per row, one block per category. Inside a block
 * each skill sits in the column of its prerequisite depth, so arrows run left to right.
 * Positions are the same whichever categories are requested.
 */
export function catalogEntries(
  categories: readonly SkillCategoryId[],
  language: Language,
): CatalogEntry[] {
  const entries: CatalogEntry[] = [];
  let blockLeft = 0;
  let rowTop = 0;
  let rowHeight = 0;

  SKILL_CATEGORIES.forEach((category, index) => {
    const items = CATALOG[category];
    const byKey = new Map(items.map((item) => [item.key, item]));
    const depthOf = (key: string): number => {
      const requires = (byKey.get(key)?.requires ?? []).filter((item) => byKey.has(item));
      return requires.length === 0 ? 0 : 1 + Math.max(...requires.map(depthOf));
    };

    // Start a new row of blocks after every second category.
    if (index > 0 && index % BLOCKS_PER_ROW === 0) {
      rowTop += rowHeight + BLOCK_GAP;
      rowHeight = 0;
      blockLeft = 0;
    }

    const rowsUsed = new Map<number, number>();
    let columns = 0;
    let rows = 0;
    for (const item of items) {
      const depth = depthOf(item.key);
      const row = rowsUsed.get(depth) ?? 0;
      rowsUsed.set(depth, row + 1);
      columns = Math.max(columns, depth + 1);
      rows = Math.max(rows, row + 1);
      if (!categories.includes(category)) continue;
      entries.push({
        id: catalogSkillId(item.key),
        name:
          typeof item.name === 'string'
            ? item.name
            : (item.name[LANGUAGE_INDEX[language]] ?? item.name[0]),
        category,
        prerequisiteIds: (item.requires ?? []).map(catalogSkillId),
        position: { x: blockLeft + depth * COLUMN_WIDTH, y: rowTop + row * ROW_HEIGHT },
      });
    }
    blockLeft += columns * COLUMN_WIDTH + BLOCK_GAP;
    rowHeight = Math.max(rowHeight, rows * ROW_HEIGHT);
  });
  return entries;
}
