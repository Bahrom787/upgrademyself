/** Radar chart of game attributes. The list next to it is the accessible alternative. */
export function Radar({
  values,
  size = 320,
  highlight,
}: {
  values: { label: string; value: number }[];
  size?: number;
  /** Label of the axis to emphasise (the player's specialization). */
  highlight?: string | undefined;
}) {
  const count = values.length;
  const center = 50;
  const radius = 34;
  const max = Math.max(10, ...values.map((item) => item.value));
  const point = (index: number, scale: number): string => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    return `${center + Math.cos(angle) * radius * scale},${center + Math.sin(angle) * radius * scale}`;
  };
  const ring = (scale: number): string => values.map((_, index) => point(index, scale)).join(' ');

  return (
    <svg
      viewBox="-36 -8 172 116"
      width={size}
      className="mx-auto h-auto max-w-full"
      aria-hidden="true"
    >
      {[0.25, 0.5, 0.75, 1].map((scale) => (
        <polygon
          key={scale}
          points={ring(scale)}
          fill="none"
          stroke="var(--sys-line)"
          strokeWidth="0.5"
        />
      ))}
      {values.map((item, index) => {
        const [x, y] = point(index, 1).split(',');
        const [lx, ly] = point(index, 1.2).split(',').map(Number);
        return (
          <g key={item.label}>
            <line
              x1={center}
              y1={center}
              x2={x}
              y2={y}
              stroke="var(--sys-line)"
              strokeWidth="0.5"
            />
            <text
              x={lx}
              y={(ly ?? 0) + 1.5}
              textAnchor={(lx ?? 0) > 55 ? 'start' : (lx ?? 0) < 45 ? 'end' : 'middle'}
              fontSize="4.2"
              fontWeight={item.label === highlight ? 700 : 400}
              fill={item.label === highlight ? 'var(--sys-primary)' : 'var(--sys-muted)'}
            >
              {item.label}
            </text>
          </g>
        );
      })}
      <polygon
        points={values.map((item, index) => point(index, item.value / max)).join(' ')}
        fill="color-mix(in srgb, var(--sys-primary) 28%, transparent)"
        stroke="var(--sys-primary)"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}
