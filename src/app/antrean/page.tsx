import { redirect } from "next/navigation";
import { loadPos } from "@/lib/data";
import { getSessionUser } from "@/lib/auth";
import { visibleAntreanTabs } from "@/lib/antrean";

/** /antrean → sub-menu pertama sesuai kewenangan role (Amir 2026-12-24). */
export default async function AntreanIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ tahap?: string }>;
}) {
  const params = await searchParams;
  const [user, pos] = await Promise.all([getSessionUser(), loadPos()]);
  const isQcOfficer = !!user && pos.some((p) => p.pipelineStage === 8);
  const tabs = visibleAntreanTabs(user?.roles ?? [], isQcOfficer);
  const wanted = tabs.find((t) => t.key === params.tahap);
  redirect((wanted ?? tabs[0])?.href ?? "/po");
}
