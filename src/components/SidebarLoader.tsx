"use client";

import { Suspense } from "react";
import Sidebar from "./Sidebar";

export function SidebarSkeleton() {
  return <div className="hidden lg:block lg:w-64" aria-hidden="true" />;
}

export default function SidebarLoader() {
  return (
    <Suspense fallback={<SidebarSkeleton />}>
      <Sidebar />
    </Suspense>
  );
}
