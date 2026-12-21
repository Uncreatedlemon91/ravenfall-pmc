import "server-only";
import { allSlots, type Orbat, type OrbatUnit } from "@/lib/roster";

/** Every squad in the ORBAT, in display order. */
export function listSquads(orbat: Orbat): OrbatUnit[] {
  const out: OrbatUnit[] = [];
  const walk = (u: OrbatUnit) => {
    if (u.kind === "squad") out.push(u);
    else u.children.forEach(walk);
  };
  orbat.roots.forEach(walk);
  return out;
}

/** The squad a member's standing slot sits in, if any. */
export function squadOf(orbat: Orbat, memberId: string): OrbatUnit | undefined {
  return listSquads(orbat).find((s) => allSlots(s).some((slot) => slot.holder?.id === memberId));
}
