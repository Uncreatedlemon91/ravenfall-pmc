/**
 * The Ravenfall mark: a diving raven reduced to a chevron and a head.
 * The same paths are used for the favicon (app/icon.svg) and share image.
 */
export const markPaths = ["M2 6h7.5L16 17.5 22.5 6H30L16 29Z", "M16 2.5l3 4-3 4-3-4Z"];

export function Mark({ size = 24, className = "text-accent" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden className={className}>
      {markPaths.map((d) => (
        <path key={d} fill="currentColor" d={d} />
      ))}
    </svg>
  );
}
