import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { createOp } from "@/app/ops/actions";
import { ActionForm } from "@/components/action-form";
import { OpFields } from "@/components/ops/op-fields";

export const metadata: Metadata = { title: "New operation" };

export default function NewOpPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <Link href="/ops" className="font-mono text-xs uppercase tracking-[0.2em] text-muted hover:text-text">
        ← All operations
      </Link>
      <p className="eyebrow mt-6">Operation order</p>
      <h1 className="display mt-3 text-4xl">New operation</h1>
      <p className="mt-3 text-muted">
        The op starts as a draft with a copy of the standing ORBAT as its slots. You write the order and adjust slots
        next, then publish it for sign-up.
      </p>
      <div className="mt-8">
        <Suspense fallback={<div className="card h-80 animate-pulse" />}>
          <RequireTier min="leader" next="/ops/new">
            {() => (
              <div className="card p-6">
                <ActionForm action={createOp} submitLabel="Create draft" buttonClassName="btn-primary px-5 py-2.5">
                  <OpFields />
                </ActionForm>
              </div>
            )}
          </RequireTier>
        </Suspense>
      </div>
    </div>
  );
}
