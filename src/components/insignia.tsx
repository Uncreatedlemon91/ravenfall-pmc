// Simplified US Army rank insignia drawn as SVG (DESIGN.md §3).
// Enlisted: chevrons and rockers. SPC: shield. Officers: gold or silver bar.

const enlisted: Record<string, { chevrons: number; rockers: number }> = {
  PVT: { chevrons: 1, rockers: 0 },
  PFC: { chevrons: 1, rockers: 1 },
  CPL: { chevrons: 2, rockers: 0 },
  SGT: { chevrons: 3, rockers: 0 },
  SSG: { chevrons: 3, rockers: 1 },
  SFC: { chevrons: 3, rockers: 2 },
};

export function RankInsignia({
  code,
  name,
  size = 20,
  className = "",
}: {
  code: string | null | undefined;
  name?: string | null;
  size?: number;
  className?: string;
}) {
  if (!code) return null;
  const label = name ?? code;
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    role: "img",
    "aria-label": label,
    className: `inline-block shrink-0 ${className}`,
  } as const;

  const e = enlisted[code];
  if (e) {
    const top = e.rockers === 0 ? 12 - e.chevrons * 2.5 : 3;
    return (
      <svg {...common} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinejoin="miter">
        <title>{label}</title>
        {Array.from({ length: e.chevrons }, (_, i) => (
          <path key={`c${i}`} d={`M3 ${top + i * 4 + 5} L12 ${top + i * 4} L21 ${top + i * 4 + 5}`} />
        ))}
        {Array.from({ length: e.rockers }, (_, i) => {
          const y = top + e.chevrons * 4 + 3 + i * 4;
          return <path key={`r${i}`} d={`M3 ${y} Q12 ${y + 5} 21 ${y}`} />;
        })}
      </svg>
    );
  }
  if (code === "SPC") {
    return (
      <svg {...common} fill="currentColor">
        <title>{label}</title>
        <path d="M12 2 L20 6 V12 C20 17 16 20.5 12 22 C8 20.5 4 17 4 12 V6 Z" opacity={0.9} />
        <path d="M12 7 L13.4 10.6 L17 10.8 L14.2 13 L15.2 16.6 L12 14.6 L8.8 16.6 L9.8 13 L7 10.8 L10.6 10.6 Z" style={{ fill: "var(--color-bg)" }} />
      </svg>
    );
  }
  if (code === "2LT" || code === "1LT") {
    const fill = code === "2LT" ? "#d4a017" : "#c0c4cc";
    return (
      <svg {...common}>
        <title>{label}</title>
        <rect x={9} y={2} width={6} height={20} rx={1} fill={fill} />
      </svg>
    );
  }
  // Recruit (unit rank): an open ring
  return (
    <svg {...common} fill="none" stroke="currentColor" strokeWidth={2}>
      <title>{label}</title>
      <circle cx={12} cy={12} r={6} opacity={0.7} />
    </svg>
  );
}
