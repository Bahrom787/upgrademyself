import { Cpu, Hammer, Map, Mountain, Orbit, ScrollText, type LucideIcon } from 'lucide-react';
import { cn } from '@/ui/cn';

const COVERS: Record<string, { icon: LucideIcon; gradient: string }> = {
  route: { icon: Map, gradient: 'linear-gradient(135deg, var(--sys-accent), var(--sys-primary))' },
  summit: {
    icon: Mountain,
    gradient: 'linear-gradient(135deg, var(--sys-primary), var(--sys-success))',
  },
  circuit: {
    icon: Cpu,
    gradient: 'linear-gradient(135deg, var(--sys-success), var(--sys-accent))',
  },
  orbit: { icon: Orbit, gradient: 'linear-gradient(135deg, var(--sys-accent), var(--sys-danger))' },
  forge: { icon: Hammer, gradient: 'linear-gradient(135deg, var(--sys-warn), var(--sys-danger))' },
  scroll: {
    icon: ScrollText,
    gradient: 'linear-gradient(135deg, var(--sys-warn), var(--sys-primary))',
  },
};

/** Original campaign cover: a theme-coloured field with a glyph. */
export function Cover({ cover, className }: { cover: string; className?: string }) {
  const { icon: Icon, gradient } = COVERS[cover] ?? COVERS.route!;
  return (
    <div
      className={cn('relative flex items-center justify-center overflow-hidden', className)}
      style={{ background: gradient }}
      aria-hidden="true"
    >
      <div className="absolute inset-0 bg-deep/55" />
      <Icon className="relative h-1/2 w-1/2 max-h-16 max-w-16 text-fg/90" strokeWidth={1.25} />
    </div>
  );
}
