import Link from "next/link";

const nav = [
  { href: "/admin/applications", label: "Applications" },
  { href: "/admin/orbat", label: "ORBAT" },
  { href: "/admin/approvals", label: "Approvals" },
  { href: "/admin/attendance", label: "Attendance" },
  { href: "/admin/catalogue", label: "Catalogue" },
];

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div>
          <p className="eyebrow">Leadership console</p>
          <h1 className="display mt-2 text-3xl">Command</h1>
        </div>
        <nav aria-label="Console" className="flex flex-wrap gap-2">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="btn-ghost px-4 py-2">
              {n.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="pt-8">{children}</div>
    </div>
  );
}
