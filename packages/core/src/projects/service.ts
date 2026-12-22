/**
 * IT Projects: a roadmap of milestones, a board of features, bugs and tasks, versions and
 * a release checklist. Quests can belong to a project; completing a quest created from a
 * board item moves that item to "done".
 */
import {
  projectInputSchema,
  projectItemInputSchema,
  projectItemSchema,
  projectSchema,
  type Project,
  type ProjectColumn,
  type ProjectInput,
  type ProjectItem,
  type ProjectItemInput,
  type ProjectRelease,
  type Quest,
  type RepoInfo,
} from '../model';
import type { StorageAdapter } from '../ports';
import { newId } from '../time';

export class ProjectNotFoundError extends Error {
  constructor(id: string) {
    super(`Project ${id} not found`);
    this.name = 'ProjectNotFoundError';
  }
}

/** Projects named in the brief. Only the names are given there, so only names are created. */
export const STARTER_PROJECTS = [
  'AETHER Browser',
  'LIFEOS',
  'ClickGuard AI',
  'KARATE',
  'Selfdev',
  'Portfolio',
  'SYSTEM',
] as const;

export function blankProject(name: string): ProjectInput {
  return {
    name,
    description: '',
    status: 'active',
    repoUrl: '',
    version: '',
    notes: '',
    goalId: null,
    skillIds: [],
    milestones: [],
    releaseChecklist: [],
  };
}

export async function createProject(
  storage: StorageAdapter,
  input: ProjectInput,
  now: Date,
  id: string = newId(),
): Promise<Project> {
  const iso = now.toISOString();
  const project = projectSchema.parse({
    ...projectInputSchema.parse(input),
    id,
    releases: [],
    repoInfo: null,
    createdAt: iso,
    updatedAt: iso,
  });
  await storage.put('projects', project);
  return project;
}

/** Adds the projects from the brief that are not there yet. Returns how many were added. */
export async function addStarterProjects(storage: StorageAdapter, now: Date): Promise<number> {
  return storage.transaction(async (tx) => {
    const iso = now.toISOString();
    let added = 0;
    for (const name of STARTER_PROJECTS) {
      const id = `starter-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      if (await tx.get('projects', id)) continue;
      await tx.put(
        'projects',
        projectSchema.parse({
          ...blankProject(name),
          id,
          releases: [],
          repoInfo: null,
          createdAt: iso,
          updatedAt: iso,
        }),
      );
      added += 1;
    }
    return added;
  });
}

export type ProjectPatch = Partial<ProjectInput> & {
  releases?: ProjectRelease[];
  repoInfo?: RepoInfo | null;
};

export async function updateProject(
  storage: StorageAdapter,
  id: string,
  patch: ProjectPatch | ((current: Project) => ProjectPatch),
  now: Date,
): Promise<Project> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('projects', id);
    if (!current) throw new ProjectNotFoundError(id);
    const changes = typeof patch === 'function' ? patch(current) : patch;
    // A repository snapshot belongs to one address: changing the address drops it.
    const repoChanged = changes.repoUrl !== undefined && changes.repoUrl !== current.repoUrl;
    const next = projectSchema.parse({
      ...current,
      ...changes,
      ...(repoChanged && changes.repoInfo === undefined ? { repoInfo: null } : {}),
      id,
      updatedAt: now.toISOString(),
    });
    await tx.put('projects', next);
    return next;
  });
}

/** Records a release: stores the version in the history and clears the checklist marks. */
export async function releaseProject(
  storage: StorageAdapter,
  id: string,
  release: { version: string; date: string; notes: string },
  now: Date,
): Promise<Project> {
  return updateProject(
    storage,
    id,
    (current) => ({
      version: release.version,
      releases: [{ id: newId(), ...release }, ...current.releases].slice(0, 500),
      releaseChecklist: current.releaseChecklist.map((item) => ({ ...item, done: false })),
    }),
    now,
  );
}

/** Deletes a project with its board. Quests stay and simply lose the link. */
export async function deleteProject(storage: StorageAdapter, id: string, now: Date): Promise<void> {
  await storage.transaction(async (tx) => {
    for (const item of await tx.findBy('projectItems', 'projectId', id)) {
      await tx.delete('projectItems', item.id);
    }
    for (const quest of await tx.getAll('quests')) {
      if (quest.projectId === id) {
        await tx.put('quests', { ...quest, projectId: null, updatedAt: now.toISOString() });
      }
    }
    await tx.delete('projects', id);
  });
}

// ── Board items ──────────────────────────────────────────────────────────────

export async function createProjectItem(
  storage: StorageAdapter,
  input: ProjectItemInput,
  now: Date,
): Promise<ProjectItem> {
  return storage.transaction(async (tx) => {
    const clean = projectItemInputSchema.parse(input);
    if (!(await tx.get('projects', clean.projectId)))
      throw new ProjectNotFoundError(clean.projectId);
    const iso = now.toISOString();
    const item = projectItemSchema.parse({
      ...clean,
      id: newId(),
      questId: null,
      createdAt: iso,
      updatedAt: iso,
    });
    await tx.put('projectItems', item);
    return item;
  });
}

export async function updateProjectItem(
  storage: StorageAdapter,
  id: string,
  patch: Partial<Omit<ProjectItemInput, 'projectId'>> & { questId?: string | null },
  now: Date,
): Promise<ProjectItem> {
  return storage.transaction(async (tx) => {
    const current = await tx.get('projectItems', id);
    if (!current) throw new Error(`Project item ${id} not found`);
    const next = projectItemSchema.parse({
      ...current,
      ...patch,
      id,
      projectId: current.projectId,
      updatedAt: now.toISOString(),
    });
    await tx.put('projectItems', next);
    return next;
  });
}

export async function deleteProjectItem(storage: StorageAdapter, id: string): Promise<void> {
  await storage.delete('projectItems', id);
}

/** Where an item sits on the board: a completed linked quest always means "done". */
export function itemColumn(item: ProjectItem, quests: readonly Quest[]): ProjectColumn {
  if (item.questId) {
    const quest = quests.find((candidate) => candidate.id === item.questId);
    if (quest?.status === 'completed') return 'done';
  }
  return item.column;
}

export interface ProjectProgress {
  /** Board items plus milestones. */
  done: number;
  total: number;
  fraction: number;
  openBugs: number;
  checklistDone: number;
  checklistTotal: number;
  /** Every release-checklist line is ticked (and there is at least one). */
  readyToRelease: boolean;
}

export function projectProgress(
  project: Project,
  items: readonly ProjectItem[],
  quests: readonly Quest[],
): ProjectProgress {
  const own = items.filter((item) => item.projectId === project.id);
  const doneItems = own.filter((item) => itemColumn(item, quests) === 'done').length;
  const doneMilestones = project.milestones.filter((milestone) => milestone.done).length;
  const total = own.length + project.milestones.length;
  const done = doneItems + doneMilestones;
  const checklistDone = project.releaseChecklist.filter((item) => item.done).length;
  return {
    done,
    total,
    fraction: total === 0 ? 0 : done / total,
    openBugs: own.filter((item) => item.kind === 'bug' && itemColumn(item, quests) !== 'done')
      .length,
    checklistDone,
    checklistTotal: project.releaseChecklist.length,
    readyToRelease:
      project.releaseChecklist.length > 0 && checklistDone === project.releaseChecklist.length,
  };
}

// ── Public repository, read-only ─────────────────────────────────────────────

/** `owner/repo` from a GitHub address, or null when it is not one. */
export function repoSlug(repoUrl: string): string | null {
  const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(repoUrl.trim());
  return match ? `${match[1]}/${match[2]}` : null;
}

/**
 * Turns the public GitHub API answer into the few fields that are shown.
 * The answer comes from the network and is not trusted: only known fields are read,
 * each is type-checked and length-limited, and nothing in it is ever executed.
 */
export function readRepoInfo(payload: unknown, now: Date): RepoInfo | null {
  if (payload === null || typeof payload !== 'object') return null;
  const data = payload as Record<string, unknown>;
  const count = (value: unknown): number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
  const pushed =
    typeof data.pushed_at === 'string' && !Number.isNaN(Date.parse(data.pushed_at))
      ? new Date(data.pushed_at).toISOString()
      : null;
  if (typeof data.full_name !== 'string') return null;
  return {
    fetchedAt: now.toISOString(),
    description: typeof data.description === 'string' ? data.description.slice(0, 500) : '',
    openIssues: count(data.open_issues_count),
    stars: count(data.stargazers_count),
    pushedAt: pushed,
    defaultBranch: typeof data.default_branch === 'string' ? data.default_branch.slice(0, 100) : '',
  };
}
