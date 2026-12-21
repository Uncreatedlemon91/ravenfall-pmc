"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { notifyMembers, siteLink } from "@/lib/discord";
import { createClient } from "@/lib/supabase/server";

export type { ActionState } from "@/lib/action-state";
import type { ActionState } from "@/lib/action-state";

export async function addComment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const applicationId = Number(formData.get("application_id"));
  const body = String(formData.get("body") ?? "").trim();
  if (!supabase || !Number.isInteger(applicationId)) return { error: "Invalid request." };
  if (body.length < 2) return { error: "Write a comment first." };
  if (body.length > 2000) return { error: "Keep comments under 2000 characters." };

  const { error } = await supabase.from("application_comments").insert({ application_id: applicationId, body });
  if (error) {
    console.error("addComment:", error.message);
    return { error: "Could not save the comment. Leaders and admins only." };
  }
  refresh();
  return { done: "Comment added." };
}

export async function decideApplication(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const applicationId = Number(formData.get("application_id"));
  const decision = formData.get("decision");
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000);
  if (!supabase || !Number.isInteger(applicationId)) return { error: "Invalid request." };
  if (decision !== "approve" && decision !== "deny") return { error: "Choose approve or deny." };

  const { error } = await supabase.rpc(decision === "approve" ? "approve_application" : "deny_application", {
    p_application_id: applicationId,
    p_note: note || null,
  });
  if (error) {
    console.error("decideApplication:", error.message);
    return { error: error.code === "42501" ? "Only an admin (PL/PSG) can decide applications." : error.message };
  }
  if (decision === "approve") after(() => welcome(supabase, applicationId));
  refresh();
  return { done: decision === "approve" ? "Approved. They are now a Recruit." : "Application denied." };
}

type Db = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/** Announces a newly approved recruit in the members' channel. */
async function welcome(supabase: Db, applicationId: number) {
  const { data } = await supabase
    .from("applications")
    .select("applicant:profiles!applications_applicant_id_fkey(discord_id, discord_name)")
    .eq("id", applicationId)
    .maybeSingle<{ applicant: { discord_id: string | null; discord_name: string } | null }>();
  const who = data?.applicant;
  if (!who) return;
  await notifyMembers(
    [
      `🎖️ **Welcome to Ravenfall, ${who.discord_id ? `<@${who.discord_id}>` : who.discord_name}!**`,
      "Say hello, find your squad, and grab a slot on the next op.",
      `Start here: ${siteLink("/me")}`,
    ].join("\n"),
    who.discord_id ? [who.discord_id] : [],
  );
}
