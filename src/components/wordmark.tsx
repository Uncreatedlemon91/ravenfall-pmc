import Link from "next/link";

/** Text-only brand mark for v1 (DESIGN.md §13: no emblem yet). */
export function Wordmark({ size = "sm" }: { size?: "sm" | "lg" }) {
  if (size === "lg") {
    return (
      <span className="inline-flex flex-col items-start">
        <span className="font-display text-6xl font-bold uppercase leading-none tracking-[0.18em] sm:text-8xl">
          Ravenfall
        </span>
        <span className="mt-3 h-1 w-24 bg-accent" aria-hidden />
      </span>
    );
  }
  return (
    <Link href="/" className="group inline-flex items-center gap-2" aria-label="Ravenfall home">
      <span className="h-5 w-1 bg-accent transition-all group-hover:h-6" aria-hidden />
      <span className="font-display text-xl font-bold uppercase tracking-[0.2em]">Ravenfall</span>
    </Link>
  );
}
