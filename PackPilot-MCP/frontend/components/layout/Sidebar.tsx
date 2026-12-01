"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  Gauge,
  LayoutDashboard,
  Luggage,
  Map,
  ReceiptText,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";

const links = [
  { name: "Overview", path: "/dashboard", Icon: LayoutDashboard, tone: "cyan" },
  { name: "My trips", path: "/dashboard/trips", Icon: Map, tone: "mint" },
  { name: "Audits", path: "/dashboard/audits", Icon: ShieldCheck, tone: "amber" },
  { name: "Calendar", path: "/dashboard/calendar", Icon: CalendarDays, tone: "sky" },
  { name: "Packing", path: "/dashboard/packing", Icon: Luggage, tone: "sand" },
  { name: "Prep & conflicts", path: "/dashboard/readiness", Icon: Gauge, tone: "teal" },
  { name: "Refunds & claims", path: "/dashboard/refunds", Icon: ReceiptText, tone: "rose" },
  { name: "Settings", path: "/dashboard/settings", Icon: Settings, tone: "slate" },
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sidebar">
      <Link href="/dashboard" className="brand" aria-label="PackPilot home">
        <img src="/packpilot-logo.jpeg" alt="PackPilot" className="brand-logo-img" />
        <span>PACKPILOT</span>
      </Link>

      <p className="sidebar-label">WORKSPACE</p>

      <nav className="sidebar-nav" aria-label="Main navigation">
        {links.map((link) => (
          <Link
            key={link.path}
            href={link.path}
            data-tab-tone={link.tone}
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
          data-tab-tone="rose"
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
