import Link from "next/link";
import { ClipboardCheck, CircleHelp } from "lucide-react";

export default function TasksContext() {
  return (
    <section className="panel mcp-card">
      <div className="panel-title-row">
        <div>
          <p className="eyebrow">MCP SOURCE · TASKS / KEEP</p>
          <h2 className="panel-title">Packing tasks</h2>
          <p className="panel-subtitle">A Google Tasks or Keep integration is not exposed by the current API.</p>
        </div>
        <span className="status-pill status-neutral">Unavailable</span>
      </div>
      <div className="empty-state">
        <div>
          <div className="empty-state-icon"><CircleHelp size={18} /></div>
          <p>No remote tasks, completion state, or permissions can be loaded. The separate packing page can generate a list through the existing packing API.</p>
        </div>
      </div>
      <Link href="/dashboard/packing" className="secondary-button button-small">
        <ClipboardCheck size={14} /> Open packing list
      </Link>
    </section>
  );
}
