import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import AdminSectionNav from "../../../components/admin/AdminSectionNav";
import UserTable from "../../../components/admin/UserTable";

export default function AdminUsersPage() {
  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader eyebrow="ADMINISTRATION" title="User management" description="User records are unavailable from the current admin API." />
        <AdminSectionNav active="/admin/users" />
        <UserTable />
      </div>
    </DashboardLayout>
  );
}