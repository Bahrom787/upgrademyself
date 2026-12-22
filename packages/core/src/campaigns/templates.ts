/**
 * Campaign and goal templates. They carry structure only — never facts such as
 * admission requirements or deadlines: those are entered by the user from official sources.
 */
import type { CampaignInput, GoalInput, Language } from '../model';
import { newId } from '../time';

type Text = readonly [en: string, ru: string, uz: string];
const INDEX: Record<Language, number> = { en: 0, ru: 1, uz: 2 };
const pick = (text: Text, language: Language): string => text[INDEX[language]] ?? text[0];

const ROAD_TO_CHINA: {
  description: Text;
  chapters: readonly { title: Text; stages: readonly Text[] }[];
  universities: readonly string[];
  questions: readonly Text[];
} = {
  description: [
    'Admission to a university in China for IT, Computer Science, Artificial Intelligence or Engineering.',
    'Поступление в университет Китая по направлению IT, Computer Science, Artificial Intelligence или Engineering.',
    'Xitoy universitetiga IT, Computer Science, Artificial Intelligence yoki Engineering yoʻnalishi boʻyicha kirish.',
  ],
  chapters: [
    {
      title: ['Reconnaissance', 'Разведка', 'Razvedka'],
      stages: [
        [
          'Study the current university requirements',
          'Изучить актуальные требования университетов',
          'Universitetlarning joriy talablarini oʻrganish',
        ],
        [
          'Explore scholarship options',
          'Изучить возможности получения стипендий',
          'Stipendiya imkoniyatlarini oʻrganish',
        ],
      ],
    },
    {
      title: ['Exams', 'Экзамены', 'Imtihonlar'],
      stages: [
        [
          'Prepare for the SAT, if it is required',
          'Подготовиться к SAT, если он необходим',
          'Agar kerak boʻlsa, SATga tayyorlanish',
        ],
        ['Prepare for IELTS', 'Подготовиться к IELTS', 'IELTSga tayyorlanish'],
        [
          'Learn Chinese, if needed',
          'Изучить китайский язык при необходимости',
          'Zarur boʻlsa, xitoy tilini oʻrganish',
        ],
      ],
    },
    {
      title: ['Knowledge', 'Знания', 'Bilim'],
      stages: [
        ['Study mathematics', 'Изучить математику', 'Matematikani oʻrganish'],
        ['Study physics', 'Изучить физику', 'Fizikani oʻrganish'],
        [
          'Develop programming skills',
          'Развить навыки программирования',
          'Dasturlash koʻnikmalarini rivojlantirish',
        ],
      ],
    },
    {
      title: ['Portfolio', 'Портфолио', 'Portfolio'],
      stages: [
        ['Build a strong portfolio', 'Создать сильное портфолио', 'Kuchli portfolio yaratish'],
        [
          'Take part in hackathons and olympiads',
          'Участвовать в хакатонах и олимпиадах',
          'Xakaton va olimpiadalarda qatnashish',
        ],
      ],
    },
    {
      title: ['Application', 'Подача', 'Hujjat topshirish'],
      stages: [
        ['Prepare the documents', 'Подготовить документы', 'Hujjatlarni tayyorlash'],
        ['Submit the applications', 'Подать заявки', 'Arizalarni topshirish'],
      ],
    },
  ],
  universities: ['Tsinghua University', 'Zhejiang University'],
  questions: [
    ['Language requirements', 'Требования к языку', 'Til talablari'],
    ['Is the SAT required', 'Нужен ли SAT', 'SAT kerakmi'],
    ['Application deadline', 'Срок подачи заявки', 'Ariza topshirish muddati'],
    ['Scholarships', 'Стипендии', 'Stipendiyalar'],
  ],
};

/** The main story campaign. Requirement rows are created empty, to be filled from official sources. */
export function roadToChina(language: Language): CampaignInput {
  return {
    title: 'ROAD TO CHINA',
    description: pick(ROAD_TO_CHINA.description, language),
    cover: 'route',
    deadline: null,
    xpReward: 5000,
    creditReward: 1000,
    goalId: null,
    chapters: ROAD_TO_CHINA.chapters.map((chapter) => ({
      id: newId(),
      title: pick(chapter.title, language),
      stages: chapter.stages.map((stage) => ({
        id: newId(),
        title: pick(stage, language),
        description: '',
        done: false,
      })),
    })),
    requirements: ROAD_TO_CHINA.universities.flatMap((university) =>
      ROAD_TO_CHINA.questions.map((question) => ({
        id: newId(),
        label: `${university}: ${pick(question, language)}`,
        value: '',
        source: '',
        checkedAt: '',
      })),
    ),
  };
}

/** Names of the additional campaigns. They start with one empty chapter. */
export const CAMPAIGN_IDEAS = [
  'Road to ML Engineer',
  'Frontend Mastery',
  'Python Mastery',
  'AI Engineer Journey',
  'Startup Journey',
  'Open Source Journey',
  'Personal Portfolio',
  'Karate Journey',
  'Reading Journey',
  'English Mastery',
] as const;

const COVERS = ['summit', 'circuit', 'orbit', 'forge', 'scroll', 'route'] as const;

export function blankCampaign(title: string, firstChapter: string): CampaignInput {
  const index = Math.max(0, (CAMPAIGN_IDEAS as readonly string[]).indexOf(title));
  return {
    title,
    description: '',
    cover: COVERS[index % COVERS.length] ?? 'route',
    deadline: null,
    xpReward: 2000,
    creditReward: 400,
    goalId: null,
    chapters: [{ id: newId(), title: firstChapter, stages: [] }],
    requirements: [],
  };
}

const STARTER_GOALS: readonly {
  title: Text;
  horizon: GoalInput['horizon'];
  area: GoalInput['area'];
  priority: GoalInput['priority'];
}[] = [
  {
    title: ['Prepare for the SAT', 'Подготовиться к SAT', 'SATga tayyorlanish'],
    horizon: 'yearly',
    area: 'learning',
    priority: 'high',
  },
  {
    title: ['Prepare for IELTS', 'Подготовиться к IELTS', 'IELTSga tayyorlanish'],
    horizon: 'yearly',
    area: 'learning',
    priority: 'high',
  },
  {
    title: [
      'Enter a suitable university in China',
      'Поступить в подходящий университет Китая',
      'Xitoyning mos universitetiga kirish',
    ],
    horizon: 'long_term',
    area: 'learning',
    priority: 'critical',
  },
  {
    title: [
      'Grow in IT and engineering',
      'Развиваться в IT и инженерии',
      'IT va muhandislikda rivojlanish',
    ],
    horizon: 'long_term',
    area: 'professional',
    priority: 'high',
  },
  {
    title: ['Become an ML/AI developer', 'Стать ML/AI-разработчиком', 'ML/AI dasturchi boʻlish'],
    horizon: 'long_term',
    area: 'professional',
    priority: 'high',
  },
  {
    title: ['Improve the portfolio', 'Улучшать портфолио', 'Portfolioni yaxshilash'],
    horizon: 'yearly',
    area: 'project',
    priority: 'medium',
  },
  {
    title: [
      'Develop my own projects',
      'Развивать собственные проекты',
      'Oʻz loyihalarimni rivojlantirish',
    ],
    horizon: 'long_term',
    area: 'project',
    priority: 'medium',
  },
  {
    title: [
      'Keep practising karate',
      'Продолжать заниматься каратэ',
      'Karate bilan shugʻullanishni davom ettirish',
    ],
    horizon: 'long_term',
    area: 'personal',
    priority: 'medium',
  },
  {
    title: ['Read regularly', 'Регулярно читать', 'Muntazam oʻqish'],
    horizon: 'long_term',
    area: 'personal',
    priority: 'medium',
  },
  {
    title: [
      'Build a balanced daily routine',
      'Выстроить сбалансированный распорядок жизни',
      'Muvozanatli kun tartibini yoʻlga qoʻyish',
    ],
    horizon: 'yearly',
    area: 'personal',
    priority: 'medium',
  },
];

export const STARTER_GOAL_COUNT = STARTER_GOALS.length;

export function starterGoals(language: Language): GoalInput[] {
  return STARTER_GOALS.map((goal) => ({
    title: pick(goal.title, language),
    description: '',
    horizon: goal.horizon,
    area: goal.area,
    priority: goal.priority,
    metric: '',
    deadline: null,
    parentId: null,
    milestones: [],
    xpReward: 500,
    creditReward: 100,
    result: '',
  }));
}
