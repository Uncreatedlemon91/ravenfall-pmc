/** Only allow same-site relative paths as post-login destinations. */
export function safeNextPath(value: unknown, fallback = "/me"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  return value;
}
