import { z } from "zod";

// Application form definition (DESIGN.md §6). Shared by the form, the server
// action that validates it, and the leadership review screen.

export const regions = [
  { value: "na-east", label: "North America (East)" },
  { value: "na-west", label: "North America (West)" },
  { value: "sa", label: "South America" },
  { value: "uk", label: "United Kingdom & Ireland" },
  { value: "eu", label: "Europe" },
  { value: "me-af", label: "Middle East & Africa" },
  { value: "asia", label: "Asia" },
  { value: "oce", label: "Oceania" },
] as const;

export const bellumHours = [
  { value: "0-10", label: "Under 10 hours" },
  { value: "10-50", label: "10–50 hours" },
  { value: "50-200", label: "50–200 hours" },
  { value: "200+", label: "200+ hours" },
] as const;

export const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export const preferredRoles = [
  { value: "any", label: "Wherever I'm needed" },
  { value: "RFL", label: "Rifleman" },
  { value: "AR", label: "Automatic Rifleman" },
  { value: "GRN", label: "Grenadier" },
  { value: "MED", label: "Medic" },
  { value: "FTL", label: "Fireteam Leader" },
  { value: "SL", label: "Squad Leader" },
  { value: "MG", label: "Machine Gun crew" },
  { value: "HAT", label: "Heavy Anti-Tank crew" },
  { value: "RRC", label: "Ranger Reconnaissance" },
  { value: "MORT", label: "Mortar crew" },
  { value: "SNOT", label: "Sniper / Spotter" },
  { value: "RSTA", label: "Drone Operator" },
] as const;

export const referralSources = [
  { value: "discord", label: "Discord" },
  { value: "reddit", label: "Reddit" },
  { value: "friend", label: "A friend or member" },
  { value: "in-game", label: "Met us in game" },
  { value: "video", label: "YouTube / Twitch" },
  { value: "other", label: "Other" },
] as const;

const values = <T extends readonly { value: string }[]>(list: T) =>
  list.map((o) => o.value) as [T[number]["value"], ...T[number]["value"][]];

const checkbox = (message: string) =>
  z.literal("on", { error: message }).transform(() => true as const);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters`)
    .optional()
    .transform((v) => v || undefined);

export const applicationSchema = z.object({
  ign: z.string().trim().min(2, "Enter your in-game name").max(32, "Keep this under 32 characters"),
  region: z.enum(values(regions), { error: "Choose your region" }),
  timezone: z.string().trim().min(1, "Choose your time zone").max(64),
  bellum_hours: z.enum(values(bellumHours), { error: "Choose how long you have played" }),
  experience: optionalText(1500),
  availability_days: z.array(z.enum(days)).min(1, "Pick at least one day"),
  availability_times: z.string().trim().min(2, "Tell us when you usually play").max(200),
  preferred_role: z.enum(values(preferredRoles), { error: "Choose a role" }),
  referral: z.enum(values(referralSources), { error: "Tell us how you found us" }),
  referral_detail: optionalText(200),
  why: z.string().trim().min(20, "Tell us a bit more (at least 20 characters)").max(2000),
  is_adult: checkbox("You must be 18 or older to join Ravenfall"),
  has_mic: checkbox("A working microphone is required"),
  agrees: checkbox("Please confirm you will follow the chain of command"),
});

export type ApplicationInput = z.input<typeof applicationSchema>;
export type ApplicationAnswers = Omit<z.output<typeof applicationSchema>, "is_adult" | "has_mic" | "agrees">;

export type ApplicationStatus = "pending" | "approved" | "denied" | "withdrawn";

export function parseApplication(formData: FormData) {
  return applicationSchema.safeParse({
    ign: formData.get("ign") ?? "",
    region: formData.get("region") ?? undefined,
    timezone: formData.get("timezone") ?? "",
    bellum_hours: formData.get("bellum_hours") ?? undefined,
    experience: formData.get("experience") ?? undefined,
    availability_days: formData.getAll("availability_days"),
    availability_times: formData.get("availability_times") ?? "",
    preferred_role: formData.get("preferred_role") ?? undefined,
    referral: formData.get("referral") ?? undefined,
    referral_detail: formData.get("referral_detail") ?? undefined,
    why: formData.get("why") ?? "",
    is_adult: formData.get("is_adult") ?? undefined,
    has_mic: formData.get("has_mic") ?? undefined,
    agrees: formData.get("agrees") ?? undefined,
  });
}

/** Human-readable label for a stored answer value. */
export function labelFor(list: readonly { value: string; label: string }[], value: unknown) {
  return list.find((o) => o.value === value)?.label ?? (typeof value === "string" ? value : "—");
}
