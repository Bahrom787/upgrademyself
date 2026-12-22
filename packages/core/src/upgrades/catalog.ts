/**
 * Built-in catalogue of skill-point upgrades. All of them change how the system looks or
 * add a convenience; none adds XP, levels or skill progress.
 */
import { ATTRIBUTES, type Language, type Upgrade, type UpgradeKind } from '../model';

type Text = readonly [en: string, ru: string, uz: string];
const pick = (text: Text, language: Language): string =>
  text[language === 'en' ? 0 : language === 'ru' ? 1 : 2];

/** Ids of the things the app knows how to draw or enable. */
export const FRAME_IDS = ['hex', 'circuit', 'aurora', 'bracket'] as const;
export const ACCENT_IDS = ['plasma', 'comet', 'prism'] as const;
export const VISUAL_IDS = ['heat', 'branches'] as const;
export const EMBLEM_IDS = ['comet', 'lotus', 'gate', 'compass', 'flame', 'crane'] as const;

interface Entry {
  key: string;
  kind: UpgradeKind;
  name: Text;
  description: Text;
  cost: number;
  value: string;
}

const title = (key: string, cost: number, name: Text): Entry => ({
  key: `title-${key}`,
  kind: 'title',
  name,
  description: [
    'A title shown next to your name.',
    'Титул рядом с именем.',
    'Ism yonida koʻrinadigan unvon.',
  ],
  cost,
  value: '',
});

const SPECIALIZATIONS: Record<(typeof ATTRIBUTES)[number], Text> = {
  knowledge: ['Explorer', 'Исследователь', 'Tadqiqotchi'],
  logic: ['Analyst', 'Аналитик', 'Tahlilchi'],
  creativity: ['Maker', 'Изобретатель', 'Ixtirochi'],
  focus: ['Deep worker', 'Мастер фокуса', 'Fokus ustasi'],
  organization: ['Strategist', 'Стратег', 'Strateg'],
  communication: ['Mentor', 'Наставник', 'Ustoz'],
  technical: ['Builder', 'Инженер', 'Muhandis'],
  wisdom: ['Sage', 'Мудрец', 'Donishmand'],
};

const ENTRIES: readonly Entry[] = [
  title('first-step', 1, ['First Step', 'Первый шаг', 'Birinchi qadam']),
  title('pathfinder', 2, ['Pathfinder', 'Следопыт', 'Yoʻl topuvchi']),
  title('iron-focus', 2, ['Iron Focus', 'Железный фокус', 'Temir fokus']),
  title('scholar', 2, ['Scholar', 'Книжник', 'Kitobxon']),
  title('way-of-karate', 2, ['Way of Karate', 'Путь каратэ', 'Karate yoʻli']),
  title('architect', 3, ['System Architect', 'Архитектор системы', 'Tizim meʼmori']),
  title('road-to-china', 3, ['On the Road to China', 'Идущий в Китай', 'Xitoy sari yoʻlda']),

  ...FRAME_IDS.map((id, index): Entry => ({
    key: `frame-${id}`,
    kind: 'frame',
    name: (
      [
        ['Hex Frame', 'Гексагональная рамка', 'Olti burchakli ramka'],
        ['Circuit Frame', 'Рамка-схема', 'Sxema ramka'],
        ['Aurora Frame', 'Рамка «Аврора»', '«Avrora» ramkasi'],
        ['Bracket Frame', 'Рамка-прицел', 'Nishon ramka'],
      ] as const
    )[index]!,
    description: [
      'A frame around your level sigil.',
      'Рамка вокруг знака уровня.',
      'Daraja belgisi atrofidagi ramka.',
    ],
    cost: index < 2 ? 2 : 3,
    value: id,
  })),

  ...ACCENT_IDS.map((id, index): Entry => ({
    key: `accent-${id}`,
    kind: 'accent',
    name: (
      [
        ['Plasma XP Bar', 'Шкала «Плазма»', '«Plazma» shkalasi'],
        ['Comet XP Bar', 'Шкала «Комета»', '«Kometa» shkalasi'],
        ['Prism XP Bar', 'Шкала «Призма»', '«Prizma» shkalasi'],
      ] as const
    )[index]!,
    description: [
      'A different look for the XP bar.',
      'Другой вид шкалы опыта.',
      'Tajriba shkalasining boshqa koʻrinishi.',
    ],
    cost: 2,
    value: id,
  })),

  {
    key: 'visual-heat',
    kind: 'visual',
    name: ['Skill Heat Map', 'Тепловая карта навыков', 'Koʻnikmalar issiqlik xaritasi'],
    description: [
      'Colours the skill tree by how much each skill has been trained.',
      'Раскрашивает дерево по тому, насколько прокачан каждый навык.',
      'Daraxtni har bir koʻnikma qanchalik rivojlanganiga qarab boʻyaydi.',
    ],
    cost: 3,
    value: 'heat',
  },
  {
    key: 'visual-branches',
    kind: 'visual',
    name: ['Branch Summary', 'Сводка по веткам', 'Tarmoqlar boʻyicha xulosa'],
    description: [
      'A panel with the total level and XP of every branch of the tree.',
      'Панель с суммарным уровнем и опытом каждой ветки дерева.',
      'Daraxtning har bir tarmogʻi boʻyicha umumiy daraja va tajriba paneli.',
    ],
    cost: 2,
    value: 'branches',
  },

  {
    key: 'templates-3',
    kind: 'templates',
    name: ['Quest Templates ×3', 'Шаблоны квестов ×3', 'Kvest shablonlari ×3'],
    description: [
      'Save up to three quests as reusable templates.',
      'Три места для собственных шаблонов квестов.',
      'Oʻz kvest shablonlaringiz uchun uchta joy.',
    ],
    cost: 2,
    value: '3',
  },
  {
    key: 'templates-7',
    kind: 'templates',
    name: ['Quest Templates +7', 'Шаблоны квестов +7', 'Kvest shablonlari +7'],
    description: [
      'Seven more places for quest templates.',
      'Ещё семь мест для шаблонов квестов.',
      'Kvest shablonlari uchun yana yettita joy.',
    ],
    cost: 3,
    value: '7',
  },

  ...ATTRIBUTES.map((attribute): Entry => ({
    key: `spec-${attribute}`,
    kind: 'specialization',
    name: SPECIALIZATIONS[attribute],
    description: [
      'A specialization shown on your profile; highlights its attribute on the radar.',
      'Специализация в профиле; выделяет свою характеристику на радаре.',
      'Profildagi ixtisoslik; radarda oʻz xususiyatini ajratib koʻrsatadi.',
    ],
    cost: 3,
    value: attribute,
  })),

  ...EMBLEM_IDS.map((id, index): Entry => ({
    key: `emblem-${id}`,
    kind: 'collectible',
    name: (
      [
        ['Comet Emblem', 'Эмблема «Комета»', '«Kometa» emblemasi'],
        ['Lotus Emblem', 'Эмблема «Лотос»', '«Nilufar» emblemasi'],
        ['Gate Emblem', 'Эмблема «Врата»', '«Darvoza» emblemasi'],
        ['Compass Emblem', 'Эмблема «Компас»', '«Kompas» emblemasi'],
        ['Flame Emblem', 'Эмблема «Пламя»', '«Alanga» emblemasi'],
        ['Crane Emblem', 'Эмблема «Журавль»', '«Turna» emblemasi'],
      ] as const
    )[index]!,
    description: [
      'A collectible emblem for your profile.',
      'Коллекционная эмблема для профиля.',
      'Profil uchun kolleksiya emblemasi.',
    ],
    cost: 1,
    value: id,
  })),
];

export const builtInUpgradeId = (key: string): string => `builtin-${key}`;

/** The built-in catalogue in the given language. */
export function builtInUpgrades(language: Language): Upgrade[] {
  const epoch = new Date(0).toISOString();
  return ENTRIES.map((entry) => ({
    id: builtInUpgradeId(entry.key),
    kind: entry.kind,
    name: pick(entry.name, language),
    description: pick(entry.description, language),
    cost: entry.cost,
    value: entry.value,
    builtIn: true,
    createdAt: epoch,
    updatedAt: epoch,
  }));
}
