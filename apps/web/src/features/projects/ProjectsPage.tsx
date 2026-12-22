import { projectProgress, type Project } from '@system/core';
import { Bug, GitBranch, Plus, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useActions } from '@/data/actions';
import { useProjectItems, useProjects, useQuests } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { ProgressBar } from '@/features/goals/GoalsPage';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Chip } from '@/ui/Field';
import { EmptyState, PageHeader } from '@/ui/Panel';

export const STATUS_TONE: Record<Project['status'], 'neutral' | 'primary' | 'warn' | 'success'> = {
  idea: 'neutral',
  active: 'primary',
  paused: 'warn',
  released: 'success',
  archived: 'neutral',
};

export function ProjectsPage() {
  const { t } = useTranslation();
  const projects = useProjects();
  const items = useProjectItems();
  const quests = useQuests();
  const actions = useActions();
  const openProjectEditor = useUi((state) => state.openProjectEditor);

  const order = { active: 0, idea: 1, paused: 2, released: 3, archived: 4 } as const;
  const sorted = [...projects].sort((a, b) => order[a.status] - order[b.status]);

  return (
    <>
      <PageHeader
        title={t('nav.projects')}
        lead={t('projects.lead')}
        actions={
          <>
            <Button onClick={() => void actions.addStarterProjects()}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {t('projects.starter.open')}
            </Button>
            <Button variant="primary" onClick={() => openProjectEditor()}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t('projects.new')}
            </Button>
          </>
        }
      />
      {projects.length === 0 ? (
        <EmptyState title={t('projects.empty.title')} hint={t('projects.empty.hint')} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="project-list">
          {sorted.map((project) => {
            const progress = projectProgress(project, items, quests);
            const linked = quests.filter((quest) => quest.projectId === project.id).length;
            return (
              <li key={project.id}>
                <Link
                  to={`/projects/${project.id}`}
                  data-testid="project-card"
                  className={cn(
                    'sys-window flex h-full flex-col gap-3 p-4 transition-colors hover:border-primary/60',
                    project.status === 'archived' && 'opacity-60',
                  )}
                >
                  <div className="flex items-start gap-2">
                    <h2 className="min-w-0 flex-1 break-words text-lg">{project.name}</h2>
                    <Chip tone={STATUS_TONE[project.status]}>
                      {t(`projects.status.${project.status}`)}
                    </Chip>
                  </div>
                  {project.description && (
                    <p className="line-clamp-2 text-sm text-muted">{project.description}</p>
                  )}
                  <div className="mt-auto flex flex-col gap-2">
                    <ProgressBar fraction={progress.fraction} label={t('projects.progress')} />
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                      <span className="tabular-nums">
                        {t('projects.doneOf', { done: progress.done, total: progress.total })}
                      </span>
                      {project.version && (
                        <span className="inline-flex items-center gap-1">
                          <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                          {project.version}
                        </span>
                      )}
                      {progress.openBugs > 0 && (
                        <span className="inline-flex items-center gap-1 text-danger">
                          <Bug className="h-3.5 w-3.5" aria-hidden="true" />
                          {progress.openBugs}
                        </span>
                      )}
                      {linked > 0 && <span>{t('projects.questsCount', { count: linked })}</span>}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
