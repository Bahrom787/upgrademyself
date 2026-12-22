import type { SkillView } from '@system/core';
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/style.css';
import { memo, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { useSettings } from '@/data/queries';
import { useUi } from '@/data/ui-store';
import { cn } from '@/ui/cn';
import { SkillRing } from './SkillRing';

interface SkillNodeData extends Record<string, unknown> {
  view: SkillView;
  dimmed: boolean;
  burst: boolean;
  levelLabel: string;
  /** 0…1 share of the most trained skill's XP, or null when the heat map is off. */
  heat: number | null;
}
type SkillNode = Node<SkillNodeData, 'skill'>;

const SkillNodeCard = memo(function SkillNodeCard({ data, selected }: NodeProps<SkillNode>) {
  const { view, dimmed, burst, levelLabel, heat } = data;
  return (
    <div
      className={cn(
        'skill-node',
        `skill-node--${view.state}`,
        selected && 'skill-node--selected',
        dimmed && 'skill-node--dimmed',
        burst && 'skill-node--burst',
        heat !== null && 'skill-node--heat',
      )}
      style={heat !== null ? ({ '--heat': heat } as CSSProperties) : undefined}
      data-testid="skill-node"
      data-heat={heat !== null ? heat.toFixed(2) : undefined}
      data-skill={view.skill.name}
      data-state={view.state}
    >
      <Handle type="target" position={Position.Left} />
      <SkillRing view={view} size={40} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium leading-tight">{view.skill.name}</span>
        <span className="block truncate text-xs text-muted">{levelLabel}</span>
      </span>
      <Handle type="source" position={Position.Right} />
    </div>
  );
});

const nodeTypes = { skill: SkillNodeCard };

/** Area of the map (in map units) shown when it first opens. */
const INITIAL_VIEW = { width: 1000, height: 520 };

interface SkillMapProps {
  views: SkillView[];
  /** Ids that match the current search/filter; others are dimmed. null = no filter. */
  highlighted: ReadonlySet<string> | null;
  /** Colour the skills by how much they have been trained. */
  heat?: boolean;
}

/** Interactive skill map: pan, zoom, drag skills, draw prerequisite links between them. */
export default function SkillMap({ views, highlighted, heat = false }: SkillMapProps) {
  const { t } = useTranslation();
  const actions = useActions();
  const settings = useSettings();
  const openSkillDetail = useUi((state) => state.openSkillDetail);
  const recentSkillUps = useUi((state) => state.recentSkillUps);
  const clearSkillUps = useUi((state) => state.clearSkillUps);

  const hottest = Math.max(1, ...views.map((view) => view.progress.totalXp));
  const built = useMemo<SkillNode[]>(
    () =>
      views.map((view) => ({
        id: view.skill.id,
        type: 'skill',
        position: view.skill.position,
        data: {
          view,
          dimmed: highlighted !== null && !highlighted.has(view.skill.id),
          burst: recentSkillUps.includes(view.skill.id),
          levelLabel:
            view.state === 'locked'
              ? t('skills.state.locked')
              : t('player.levelFull', { level: view.progress.level }),
          // A square root keeps lightly trained skills visibly warm.
          heat: heat ? Math.sqrt(view.progress.totalXp / hottest) : null,
        },
      })),
    [views, highlighted, recentSkillUps, t, heat, hottest],
  );
  // Open on the top-left part of the map at a readable zoom instead of shrinking a large
  // tree to fit. Computed once: later edits must not move the camera.
  const [initialFocus] = useState(() => {
    if (views.length === 0) return [];
    const left = Math.min(...views.map((view) => view.skill.position.x));
    const top = Math.min(...views.map((view) => view.skill.position.y));
    return views
      .filter(
        ({ skill }) =>
          skill.position.x <= left + INITIAL_VIEW.width &&
          skill.position.y <= top + INITIAL_VIEW.height,
      )
      .map(({ skill }) => ({ id: skill.id }));
  });
  const [nodes, setNodes, onNodesChange] = useNodesState<SkillNode>(built);
  useEffect(() => setNodes(built), [built, setNodes]);

  // The level-up animation plays once, then the marks are cleared.
  useEffect(() => {
    if (recentSkillUps.length === 0) return;
    const timer = window.setTimeout(clearSkillUps, 2600);
    return () => window.clearTimeout(timer);
  }, [recentSkillUps, clearSkillUps]);

  const edges = useMemo<Edge[]>(() => {
    const known = new Set(views.map((view) => view.skill.id));
    const levelOf = new Map(views.map((view) => [view.skill.id, view.progress.level]));
    const result: Edge[] = [];
    for (const { skill } of views) {
      for (const id of skill.prerequisiteIds) {
        if (!known.has(id)) continue;
        const met = (levelOf.get(id) ?? 0) >= 1;
        result.push({
          id: `requires:${id}:${skill.id}`,
          source: id,
          target: skill.id,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: met ? 'var(--sys-primary)' : 'var(--sys-line)',
          },
          style: { stroke: met ? 'var(--sys-primary)' : 'var(--sys-line)', strokeWidth: 1.5 },
          animated: met && settings.motion === 'full',
        });
      }
      if (skill.parentId && known.has(skill.parentId)) {
        result.push({
          id: `parent:${skill.parentId}:${skill.id}`,
          source: skill.parentId,
          target: skill.id,
          style: { stroke: 'var(--sys-accent)', strokeWidth: 1, strokeDasharray: '4 4' },
        });
      }
    }
    return result;
  }, [views, settings.motion]);

  const onConnect = (connection: Connection): void => {
    const { source, target } = connection;
    if (!source || !target || source === target) return;
    void actions.updateSkill(target, (current) => ({
      prerequisiteIds: [...current.prerequisiteIds, source],
    }));
  };

  const onEdgesDelete = (deleted: Edge[]): void => {
    for (const edge of deleted) {
      const [kind, from, to] = edge.id.split(':');
      if (!from || !to) continue;
      void actions.updateSkill(to, (current) =>
        kind === 'parent'
          ? { parentId: null }
          : { prerequisiteIds: current.prerequisiteIds.filter((id) => id !== from) },
      );
    }
  };

  return (
    <div
      className="skill-map sys-window h-[68dvh] min-h-[420px] overflow-hidden"
      data-testid="skill-map"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStop={(_event, _node, dragged) =>
          void actions.moveSkills(
            Object.fromEntries(dragged.map((item) => [item.id, item.position])),
          )
        }
        onNodeClick={(_event, node) => openSkillDetail(node.id)}
        onConnect={onConnect}
        onEdgesDelete={onEdgesDelete}
        fitView
        fitViewOptions={{ nodes: initialFocus, padding: 0.08, maxZoom: 1.1 }}
        minZoom={0.15}
        maxZoom={2}
        nodesConnectable
        deleteKeyCode={['Backspace', 'Delete']}
        proOptions={{ hideAttribution: false }}
        aria-label={t('skills.map.label')}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--sys-line)" />
        <Controls showInteractive={false} />
        <MiniMap
          pannable
          zoomable
          className="max-md:hidden"
          nodeColor={(node) =>
            (node.data as SkillNodeData).view.state === 'active'
              ? 'var(--sys-primary)'
              : 'var(--sys-line)'
          }
          maskColor="color-mix(in srgb, var(--sys-bg-deep) 70%, transparent)"
          bgColor="var(--sys-panel-solid)"
        />
      </ReactFlow>
    </div>
  );
}
