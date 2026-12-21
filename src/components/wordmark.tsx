import Link from "next/link";
import { Mark } from "./mark";

/** The Ravenfall wordmark: the diving-raven mark plus the name. */
export function Wordmark({ size = "sm" }: { size?: "sm" | "lg" }) {
  if (size === "lg") {
    return (
      <span className="inline-flex flex-col items-start">
        <span className="font-display text-6xl font-bold uppercase leading-none tracking-[0.1em] sm:text-8xl sm:tracking-[0.18em]">
          Ravenfall
        </span>
        <span className="mt-3 h-1 w-24 bg-accent" aria-hidden />
      </span>
    );
  }
  return (
    <Link href="/" className="group inline-flex items-center gap-2" aria-label="Ravenfall home">
      <span className="logo-reveal inline-flex">
        <Mark size={22} className="text-accent transition-transform group-hover:translate-y-0.5" />
      </span>
      <span className="font-display text-xl font-bold uppercase tracking-[0.2em]">Ravenfall</span>
    </Link>
  );
}
