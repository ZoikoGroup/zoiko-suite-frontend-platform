import type { Metadata } from "next";
import { Breadcrumbs } from "@/components/admin/shared/Breadcrumbs";
import { Card } from "@/components/ui";
import { readServiceRegister } from "@/lib/api/service-register";
import {
  CenterKpis,
  CenterTabs,
  DomainGrid,
  DomainInspector,
  Ownership,
  ServiceRegister,
} from "@/components/admin/platform/control-center/views";
import { queryOf } from "@/components/admin/platform/control-center/state";

export const metadata: Metadata = {
  title: "Services Control Center | Zoiko Suite",
};

// Readiness is probed on every request: a cached page would report a service as
// live after it went down.
export const dynamic = "force-dynamic";

export default async function ServicesControlCenterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = queryOf(await searchParams);
  const { domains, services, summary, checkedAt } = await readServiceRegister();
  const selected = domains.find((d) => d.key === q.domain) ?? domains.find((d) => d.key === "finance") ?? domains[0];

  return (
    <div className="space-y-4">
      <header className="mb-2 animate-fade-up">
        <Breadcrumbs />
        <h1 className="mt-2 text-[28px] font-bold leading-tight tracking-tight text-navy-950 sm:text-[30px] dark:text-white">
          Architecture &amp; Services Control Center
        </h1>
        <p className="mt-1.5 text-[14px] text-slate-500 dark:text-slate-400">
          Every domain and microservice, who owns it, and whether it is live.
        </p>
      </header>

      <CenterKpis summary={summary} />
      <CenterTabs q={q} counts={{ services: summary.services }} />

      {q.tab === "domains" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_30rem]">
          <DomainGrid q={q} domains={domains} selected={selected.key} />
          <div className="xl:sticky xl:top-4 xl:self-start">
            <DomainInspector q={q} domain={selected} services={services} />
          </div>
        </div>
      )}
      {q.tab === "services" && <ServiceRegister q={q} domains={domains} services={services} />}
      {q.tab === "ownership" && <Ownership domains={domains} services={services} summary={summary} />}

      {/* pr-24 keeps the text clear of the floating assistant button. */}
      <Card className="p-4 pr-24 text-[12px] text-slate-500 dark:text-slate-400">
        <p>
          <span className="font-semibold text-slate-600 dark:text-slate-300">Sources.</span> Domains 1–11 and their services: the platform
          brief §3. Domains 12–13, owners and release state: the Architecture &amp; Services design (v2.2). Ports: the console&apos;s service
          registry. Status: a readiness probe of each service, taken {checkedAt.slice(11, 19)} UTC. Counts are computed from this data.
        </p>
      </Card>
    </div>
  );
}
