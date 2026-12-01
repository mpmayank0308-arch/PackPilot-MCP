"use client";

import { Users } from "lucide-react";

export default function UserTable() {
  return (
    <section className="panel">
      <div className="panel-title-row">
        <div><p className="eyebrow">ADMINISTRATION</p><h2 className="panel-title">User management</h2><p className="panel-subtitle">Account data is not exposed by the current admin API.</p></div>
        <Users size={18} color="var(--accent-light)" />
      </div>
      <div className="empty-state">
        <div>
          <div className="empty-state-icon"><Users size={18} /></div>
          <p>The available admin API provides aggregate user counts only. No user list or management actions are available, so this table cannot be populated safely.</p>
        </div>
      </div>
    </section>
  );
}