import OrdersChart from "@/components/Admin/Dashboard/Dashboard-Main/OrdersChart";
import Summary from "@/components/Admin/Dashboard/Dashboard-Main/Summary";

export const metadata = { title: "Dashboard" };

export default function Page() {
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <Summary />
      <OrdersChart />
    </div>
  );
}
