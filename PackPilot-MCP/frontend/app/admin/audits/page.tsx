import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import AdminSectionNav from "../../../components/admin/AdminSectionNav";
import CollisionDetector from "../../../components/audits/CollisionDetector";

export default function AdminAuditsPage() {
  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader eyebrow="ADMINISTRATION" title="Audit monitoring" description="Inspect schedule findings recorded by the audit service." />
        <AdminSectionNav active="/admin/audits" />
        <CollisionDetector />
      </div>
    </DashboardLayout>
  );
}