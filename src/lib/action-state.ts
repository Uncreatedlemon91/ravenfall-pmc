export type ActionState = { error?: string; done?: string };

/** Turns a Supabase/Postgres error into a message for the person who acted. */
export function friendlyError(error: { code?: string; message: string }): string {
  if (error.code === "42501") return error.message.includes("row-level") ? "You do not have permission to do that." : error.message;
  if (error.code === "23505") return "That already exists.";
  if (error.code === "P0001" || error.code === "P0002") return error.message;
  console.error(error);
  return "Something went wrong. Please try again.";
}
