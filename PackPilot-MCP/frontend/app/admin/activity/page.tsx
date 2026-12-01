import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import AdminSectionNav from "../../../components/admin/AdminSectionNav";
import ActivityLog from "../../../components/admin/ActivityLog";

export default function AdminActivityPage() {
  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader eyebrow="ADMINISTRATION" title="Activity log" description="Review activity records returned by the admin service." />
        <AdminSectionNav active="/admin/activity" />
        <ActivityLog />
      </div>
    </DashboardLayout>
  );
}