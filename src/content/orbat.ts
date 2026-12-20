// Standing ORBAT shape for the landing-page preview. Mirrors supabase/seed.sql.
// The live, editable ORBAT (read from the database) arrives in Phase 3.

export type PreviewElement = { name: string; callsign?: string; roles: string[] };
export type PreviewSquad = { name: string; callsign: string; leader: string; teams: PreviewElement[] };

export const orbatPreview: { hq: PreviewElement; squads: PreviewSquad[] } = {
  hq: { name: "Platoon HQ", roles: ["PL", "PSG", "PMED", "RSTA"] },
  squads: [1, 2].map((n) => ({
    name: "Rifle Squad",
    callsign: `1-${n}`,
    leader: "SL",
    teams: [
      { name: "Alpha", roles: ["FTL", "AR", "GRN", "MED"] },
      { name: "Bravo", roles: ["FTL", "AR", "GRN", "RFL"] },
    ],
  })),
};

export const roleNames: Record<string, string> = {
  PL: "Platoon Leader",
  PSG: "Platoon Sergeant",
  PMED: "Platoon Medic",
  RSTA: "Drone Operator",
  SL: "Squad Leader",
  FTL: "Fireteam Leader",
  AR: "Automatic Rifleman",
  GRN: "Grenadier",
  MED: "Medic",
  RFL: "Rifleman",
};
