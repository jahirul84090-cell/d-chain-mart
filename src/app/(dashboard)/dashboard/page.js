import OrdersChart from "@/components/Admin/Dashboard/Dashboard-Main/OrdersChart";
import Summary from "@/components/Admin/Dashboard/Dashboard-Main/Summary";
import React from "react";

const page = () => {
  return (
    <>
      <div className="space-y-8 p-4 md:p-6">
        <Summary />
        <OrdersChart />
      </div>
    </>
  );
};

export default page;
