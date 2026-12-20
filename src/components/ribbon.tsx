/** A service ribbon drawn from its colour stripes. */
export function Ribbon({ colors, title, className = "" }: { colors: string[]; title: string; className?: string }) {
  return (
    <span
      title={title}
      role="img"
      aria-label={title}
      className={`inline-flex h-3.5 w-10 overflow-hidden rounded-[2px] ring-1 ring-black/40 ${className}`}
    >
      {colors.map((c, i) => (
        <span key={i} className="h-full flex-1" style={{ backgroundColor: c }} />
      ))}
    </span>
  );
}
