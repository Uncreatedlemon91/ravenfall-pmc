"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Renders children except on the listed paths (exact match) or under the listed prefixes. */
export function HideOn({ paths = [], prefixes = [], children }: { paths?: string[]; prefixes?: string[]; children: ReactNode }) {
  const pathname = usePathname();
  const hidden = paths.includes(pathname) || prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  return hidden ? null : <>{children}</>;
}
