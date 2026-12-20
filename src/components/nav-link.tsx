"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";

/** True when `href` is the current page or a parent of it. Hash links never match. */
export function useIsActive(href: string, exact = false) {
  const pathname = usePathname();
  if (href.includes("#")) return false;
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

type Props = {
  href: string;
  children: ReactNode;
  className?: string;
  activeClassName?: string;
  inactiveClassName?: string;
  exact?: boolean;
  onClick?: () => void;
};

/**
 * A link that marks itself as the current page (aria-current) and styles
 * itself to match. The current path is only known at request time, so during
 * prerendering it renders as a plain link and highlights once streamed in.
 */
export function NavLink(props: Props) {
  return (
    <Suspense fallback={<PlainLink {...props} active={false} />}>
      <ActiveLink {...props} />
    </Suspense>
  );
}

function ActiveLink(props: Props) {
  return <PlainLink {...props} active={useIsActive(props.href, props.exact)} />;
}

function PlainLink({
  href,
  children,
  className = "",
  activeClassName = "text-text",
  inactiveClassName = "text-muted hover:text-text",
  onClick,
  active,
}: Props & { active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={`${className} ${active ? activeClassName : inactiveClassName}`}
    >
      {children}
    </Link>
  );
}
