import { buildNoteGraph, type Note } from '@system/core';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/style.css';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/** The web of notes: every note is a node, every [[link]] an arrow. */
export default function NoteGraph({
  notes,
  onOpen,
}: {
  notes: Note[];
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { nodes, edges } = useMemo(() => {
    const graph = buildNoteGraph(notes);
    // Most connected notes sit in the middle, the rest on rings around them.
    const degree = (id: string): number =>
      (graph.outgoing.get(id)?.length ?? 0) + (graph.backlinks.get(id)?.length ?? 0);
    const sorted = [...notes].sort((a, b) => degree(b.id) - degree(a.id));
    const placed: Node[] = [];
    let ring = 0;
    let index = 0;
    while (index < sorted.length) {
      const capacity = ring === 0 ? 1 : ring * 6;
      const radius = ring * 230;
      for (let slot = 0; slot < capacity && index < sorted.length; slot += 1, index += 1) {
        const note = sorted[index]!;
        const angle = (slot / capacity) * Math.PI * 2 + ring * 0.4;
        placed.push({
          id: note.id,
          position: { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius * 0.7 },
          data: { label: note.title },
          className: 'note-node',
          draggable: true,
        });
      }
      ring += 1;
    }
    const links: Edge[] = [];
    for (const [from, targets] of graph.outgoing) {
      for (const to of targets) {
        links.push({
          id: `${from}->${to}`,
          source: from,
          target: to,
          type: 'straight',
          markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--sys-accent)' },
          style: { stroke: 'var(--sys-accent)', strokeWidth: 1.5 },
        });
      }
    }
    return { nodes: placed, edges: links };
  }, [notes]);

  return (
    <div className="note-graph h-[min(70dvh,40rem)] min-h-80" data-testid="note-graph">
      <ReactFlow
        defaultNodes={nodes}
        defaultEdges={edges}
        key={notes.map((note) => `${note.id}:${note.updatedAt}`).join('|')}
        onNodeClick={(_event, node) => onOpen(node.id)}
        nodesConnectable={false}
        fitView
        fitViewOptions={{ padding: 0.15, maxZoom: 1.2 }}
        minZoom={0.2}
        maxZoom={2}
        aria-label={t('knowledge.graph.label')}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--sys-line)" />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
