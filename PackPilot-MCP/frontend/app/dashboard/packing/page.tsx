import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import PackingChecklist from "../../../components/packing/PackingChecklist";

export default function PackingPage() {
  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader
          eyebrow="TRAVEL ESSENTIALS"
          title="Packing"
          description="Generate a destination-aware packing list and track your own checklist."
        />
        <PackingChecklist />
      </div>
    </DashboardLayout>
  );
}