import DashboardLayout from "../../components/layout/DashboardLayout";
import PageHeader from "../../components/dashboard/PageHeader";
import AdminSectionNav from "../../components/admin/AdminSectionNav";
import AdminStats from "../../components/admin/AdminStats";
import ActivityLog from "../../components/admin/ActivityLog";

export default function AdminPage() {
  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader eyebrow="PACKPILOT CONTROL" title="Admin overview" description="Monitor the workspace using metrics provided by the admin API." />
        <AdminSectionNav active="/admin" />
        <AdminStats />
        <div className="spacer-top-lg"><ActivityLog /></div>
      </div>
    </DashboardLayout>
  );
}