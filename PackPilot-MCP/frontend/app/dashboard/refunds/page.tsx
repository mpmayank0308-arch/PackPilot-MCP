import DashboardLayout from "../../../components/layout/DashboardLayout";
import PageHeader from "../../../components/dashboard/PageHeader";
import RefundAssistant from "../../../components/refunds/RefundAssistant";

export default function RefundsPage() {
  return (
    <DashboardLayout>
      <div className="page-container">
        <PageHeader
          eyebrow="DISRUPTION & REFUNDS"
          title="Flight refunds & claims"
          description="Detect delays or cancellations, view airline-specific refund links and steps, generate claim kits, and track refunds."
        />
        <RefundAssistant />
      </div>
    </DashboardLayout>
  );
}
