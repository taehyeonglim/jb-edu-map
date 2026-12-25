import { Suspense } from "react";

import Dashboard from "@/components/Dashboard";
import DashboardSkeleton from "@/components/DashboardSkeleton";

export default function Home() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      {/* This page is made once, by the build. A key that is added later needs a new one. */}
      <Dashboard canAsk={!!process.env.ANTHROPIC_API_KEY} />
    </Suspense>
  );
}
