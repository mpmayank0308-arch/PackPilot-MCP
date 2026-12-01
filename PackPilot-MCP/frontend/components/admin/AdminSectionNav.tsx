import Link from "next/link";

const sections = [
  ["Overview", "/admin", "rose"],
  ["Users", "/admin/users", "cyan"],
  ["Activity", "/admin/activity", "mint"],
  ["Analytics", "/admin/analytics", "violet"],
  ["Audits", "/admin/audits", "amber"],
] as const;

export default function AdminSectionNav({ active }: { active: string }) {
  return (
    <nav className="admin-tabs" aria-label="Admin sections">
      {sections.map(([label, href, tone]) => (
        <Link key={href} href={href} data-tab-tone={tone} className={`admin-tab ${active === href ? "active" : ""}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
