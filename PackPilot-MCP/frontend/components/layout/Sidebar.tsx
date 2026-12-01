"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  Boxes,
  Gauge,
  LayoutDashboard,
  Luggage,
  Map,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";

const links = [
  { name: "Overview", path: "/dashboard", Icon: LayoutDashboard },
  { name: "MCP architecture", path: "/dashboard/architecture", Icon: Boxes },
  { name: "My trips", path: "/dashboard/trips", Icon: Map },
  { name: "Audits", path: "/dashboard/audits", Icon: ShieldCheck },
  { name: "Calendar", path: "/dashboard/calendar", Icon: CalendarDays },
  { name: "Packing", path: "/dashboard/packing", Icon: Luggage },
  { name: "Readiness", path: "/dashboard/readiness", Icon: Gauge },
  { name: "Settings", path: "/dashboard/settings", Icon: Settings },
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sidebar">
      <Link href="/dashboard" className="brand" aria-label="PackPilot home">
        <span className="brand-mark">P</span>
        <span>PACKPILOT</span>
      </Link>

      <p className="sidebar-label">WORKSPACE</p>

      <nav className="sidebar-nav" aria-label="Main navigation">
        {links.map((link) => (
          <Link
            key={link.path}
            href={link.path}
            className={`sidebar-link ${pathname === link.path ? "active" : ""}`}
            aria-current={pathname === link.path ? "page" : undefined}
          >
            <link.Icon size={16} aria-hidden="true" />
            <span>{link.name}</span>
          </Link>
        ))}
      </nav>

      <div className="sidebar-spacer" />
      <p className="sidebar-label sidebar-admin">ADMINISTRATION</p>
      <nav className="sidebar-nav sidebar-admin" aria-label="Administration">
        <Link
          href="/admin"
          className={`sidebar-link ${pathname.startsWith("/admin") ? "active" : ""}`}
          aria-current={pathname.startsWith("/admin") ? "page" : undefined}
        >
          <Users size={16} aria-hidden="true" />
          <span>Admin console</span>
        </Link>
      </nav>
      <div className="sidebar-status">
        <span className="online-dot" />
        API status is reported in each view
      </div>
    </aside>
  );
}
