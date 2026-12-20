"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { parseApplication, type ApplicationAnswers } from "@/lib/applications";
import { notifyLeadership } from "@/lib/discord";
import { createClient } from "@/lib/supabase/server";

export type ApplyState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  /** What was submitted, so the form can be refilled after an error. */
  values?: Record<string, string | string[]>;
  /** Changes on every submission so the form remounts with `values`. */
  attempt?: number;
};

function submittedValues(formData: FormData) {
  const values: Record<string, string | string[]> = {};
  for (const key of new Set(formData.keys())) {
    if (key.startsWith("$")) continue; // React's internal action fields
    const all = formData.getAll(key).filter((v): v is string => typeof v === "string");
    values[key] = key === "availability_days" ? all : (all[0] ?? "");
  }
  return values;
}

export async function submitApplication(prev: ApplyState, formData: FormData): Promise<ApplyState> {
  const result = await submit(formData);
  if (result.ok) return result;
  return { ...result, values: submittedValues(formData), attempt: (prev.attempt ?? 0) + 1 };
}

async function submit(formData: FormData): Promise<ApplyState> {
  const supabase = await createClient();
  if (!supabase) return { error: "Applications are not set up on this deployment yet." };

  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims.sub) return { error: "Your session has expired. Please sign in again." };

  const parsed = parseApplication(formData);
  if (!parsed.success) {
    return {
      error: "Please fix the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  // The confirmations are required by the schema; only is_adult is stored separately.
  const { is_adult, ...rest } = parsed.data;
  const answers: ApplicationAnswers = {
    ign: rest.ign,
    region: rest.region,
    timezone: rest.timezone,
    bellum_hours: rest.bellum_hours,
    experience: rest.experience,
    availability_days: rest.availability_days,
    availability_times: rest.availability_times,
    preferred_role: rest.preferred_role,
    referral: rest.referral,
    referral_detail: rest.referral_detail,
    why: rest.why,
  };
  const { error } = await supabase.from("applications").insert({ answers, is_adult });

  if (error) {
    if (error.code === "23505") return { error: "You already have an application waiting for review." };
    if (error.message.includes("already a member")) return { error: "You are already a member of Ravenfall." };
    console.error("submitApplication:", error.message);
    return { error: "Something went wrong submitting your application. Please try again." };
  }

  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  after(() =>
    notifyLeadership(
      `**New application:** ${answers.ign} (${answers.region}, prefers ${answers.preferred_role}).` +
        (site ? ` Review it at ${site}/admin/applications` : ""),
    ),
  );

  refresh();
  return { ok: true };
}

export async function withdrawApplication(formData: FormData) {
  const supabase = await createClient();
  const id = Number(formData.get("id"));
  if (!supabase || !Number.isInteger(id)) return;
  const { error } = await supabase.rpc("withdraw_application", { p_application_id: id });
  if (error) console.error("withdrawApplication:", error.message);
  refresh();
}
