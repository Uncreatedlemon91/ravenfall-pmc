import type { Metadata } from "next";
import { Suspense } from "react";
import { DiscordSignIn } from "@/components/discord-sign-in";
import { PageShell } from "@/components/page-shell";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { safeNextPath } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Sign in" };

const errors: Record<string, string> = {
  oauth: "Discord sign-in could not start. Please try again.",
  callback: "Sign-in did not complete. Please try again.",
  "not-configured": "Sign-in is not set up on this deployment yet.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <PageShell eyebrow="Member access" title="Sign in">
      <p className="text-muted">
        Ravenfall uses your Discord account. We only read your Discord name and avatar.
      </p>
      <div className="card mt-8 space-y-4 p-6">
        <Suspense fallback={<DiscordSignIn />}>
          <LoginForm searchParams={searchParams} />
        </Suspense>
        {!isSupabaseConfigured ? (
          <p className="text-sm text-warn">Sign-in is not configured on this deployment yet.</p>
        ) : null}
      </div>
    </PageShell>
  );
}

async function LoginForm({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const error = typeof params.error === "string" ? errors[params.error] : undefined;
  return (
    <>
      {error ? (
        <p role="alert" className="rounded-sm border border-accent/50 bg-accent/10 px-3 py-2 text-sm">
          {error}
        </p>
      ) : null}
      <DiscordSignIn next={safeNextPath(params.next)} />
    </>
  );
}
