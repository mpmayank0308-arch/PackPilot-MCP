import Link from "next/link";

const sections = [
  ["Overview", "/admin"],
  ["Users", "/admin/users"],
  ["Activity", "/admin/activity"],
  ["Analytics", "/admin/analytics"],
  ["Audits", "/admin/audits"],
];

export default function AdminSectionNav({ active }: { active: string }) {
  return (
    <nav className="admin-tabs" aria-label="Admin sections">
      {sections.map(([label, href]) => (
        <Link key={href} href={href} className={`admin-tab ${active === href ? "active" : ""}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
