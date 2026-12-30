import Link from "next/link";
import { AlertTriangle, ArrowRight, Boxes, Layers, Network, ShieldAlert, Users } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import { cn } from "@/lib/utils";
import {
  ownerCountMismatch,
  type RegisterDomain,
  type RegisterService,
  type RegisterSummary,
} from "@/lib/api/service-register";
import { BASE, STATUS_VIEW, TABS, carried, href, type CenterQuery } from "./state";
import { LiveSearchInput } from "@/components/admin/console/LiveSearchInput";

const H2 = "text-[16px] font-semibold tracking-tight text-navy-950 dark:text-slate-100";
const SUB = "mt-0.5 text-[12px] text-slate-500 dark:text-slate-400";

function pct(n: number, of: number): string {
  return of === 0 ? "0%" : `${Math.round((n / of) * 1000) / 10}%`;
}

// ── KPI tiles ────────────────────────────────────────────────────────────────

export function CenterKpis({ summary }: { summary: RegisterSummary }) {
  const tiles = [
    { icon: Layers, value: summary.domains, label: "Engineering domains", note: "Back-end service groups" },
    { icon: Boxes, value: summary.services, label: "Microservices", note: "Across all domains" },
    {
      icon: Users,
      value: `${summary.assigned} / ${summary.services}`,
      label: "Services assigned",
      note: `${pct(summary.assigned, summary.services)} have an owning engineer`,
    },
    {
      icon: Network,
      value: `${summary.ready} / ${summary.monitored}`,
      label: "Live now",
      note: `Readiness probed on load · ${summary.services - summary.monitored} not connected`,
    },
    {
      icon: AlertTriangle,
      value: summary.unassigned,
      label: "Unassigned services",
      note: summary.unassigned ? "Domain 13 · Payments & P2P" : "Every service has an owner",
      danger: summary.unassigned > 0,
      to: summary.unassigned ? { owner: "unassigned", tab: "services" } : undefined,
    },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {tiles.map((t) => {
        const body = (
          <Card
            className={cn(
              "flex h-full items-center gap-3 p-4",
              t.danger && "border-rose-200 bg-rose-50/60 dark:border-rose-500/30 dark:bg-rose-500/5",
            )}
          >
            <span
              className={cn(
                "flex h-11 w-11 shrink-0 items-center justify-center rounded-full",
                t.danger ? "bg-rose-100 text-rose-600 dark:bg-rose-500/15" : "bg-navy-50 text-navy-700 dark:bg-navy-500/10 dark:text-navy-300",
              )}
            >
              <t.icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className={cn("text-[24px] font-bold leading-none", t.danger ? "text-rose-600" : "text-navy-950 dark:text-white")}>{t.value}</p>
              <p className="mt-1 text-[13px] font-semibold text-navy-950 dark:text-slate-100">{t.label}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.note}</p>
            </div>
          </Card>
        );
        return t.to ? (
          <Link key={t.label} href={`${BASE}?tab=${t.to.tab}&owner=${t.to.owner}`} className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400/70">
            {body}
          </Link>
        ) : (
          <div key={t.label}>{body}</div>
        );
      })}
    </div>
  );
}

// ── tabs ─────────────────────────────────────────────────────────────────────

export function CenterTabs({ q, counts }: { q: CenterQuery; counts: Partial<Record<CenterQuery["tab"], number>> }) {
  return (
    <nav aria-label="Control center views" className="flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
      {TABS.map(([key, label]) => {
        const active = q.tab === key;
        return (
          <Link
            key={key}
            href={href({ tab: key }, {})}
            aria-current={active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap border-b-2 px-4 py-2.5 text-[13px] font-semibold transition-colors",
              active
                ? "border-gold-500 text-navy-950 dark:text-white"
                : "border-transparent text-slate-500 hover:text-navy-900 dark:text-slate-400 dark:hover:text-slate-100",
            )}
          >
            {label}
            {counts[key] != null && <span className="ml-1 text-slate-400">({counts[key]})</span>}
          </Link>
        );
      })}
    </nav>
  );
}

// ── domain view ──────────────────────────────────────────────────────────────

function OwnerLine({ domain }: { domain: RegisterDomain }) {
  if (domain.owners.length === 0) return <span className="font-semibold text-rose-600">Unassigned ({domain.services.length})</span>;
  return <span className="font-semibold text-navy-800 dark:text-navy-200">{domain.owners.map((o) => `${o.name} (${o.services})`).join(" · ")}</span>;
}

export function DomainGrid({ q, domains, selected }: { q: CenterQuery; domains: RegisterDomain[]; selected?: string }) {
  return (
    <Card className="p-5">
      <h2 className={H2}>Engineering domains</h2>
      <p className={SUB}>All {domains.length} domains with service counts, ownership and the console pages that serve them.</p>
      <div className="mt-4 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {domains.map((d) => {
          const assigned = d.owners.length > 0;
          const active = d.key === selected;
          return (
            <Link
              key={d.key}
              href={href(q, { domain: d.key })}
              scroll={false}
              aria-current={active ? "true" : undefined}
              className={cn(
                "block rounded-xl border p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400/70",
                d.release.blocked
                  ? "border-rose-200 bg-rose-50/50 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/5"
                  : active
                    ? "border-gold-400 bg-gold-50/40 dark:border-gold-500/50 dark:bg-gold-500/5"
                    : "border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900",
              )}
            >
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[14px] font-bold",
                    active ? "bg-gold-500 text-white" : "bg-navy-50 text-navy-700 dark:bg-navy-500/10 dark:text-navy-300",
                  )}
                >
                  {d.number}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[14px] font-semibold text-navy-950 dark:text-slate-100">{d.label}</p>
                    {d.release.blocked ? (
                      <Badge tone="danger" className="shrink-0 whitespace-nowrap">Release blocked</Badge>
                    ) : (
                      <Badge tone={assigned ? "success" : "danger"} className="shrink-0 whitespace-nowrap">{assigned ? "Assigned" : "Unassigned"}</Badge>
                    )}
                  </div>
                  <p className="text-[12px] text-slate-500 dark:text-slate-400">{d.services.length} services</p>
                  <p className="mt-2 line-clamp-2 text-[12px] text-slate-600 dark:text-slate-300">{d.description}</p>
                  <p className="mt-2 text-[12px] text-slate-600 dark:text-slate-300">
                    Owners: <OwnerLine domain={d} />
                  </p>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </Card>
  );
}

export function DomainInspector({ q, domain, services }: { q: CenterQuery; domain: RegisterDomain; services: RegisterService[] }) {
  const own = services.filter((s) => s.domainKey === domain.key);
  const monitored = own.filter((s) => s.state !== "unconfigured" && s.state !== "not-deployed");
  const ready = monitored.filter((s) => s.state === "ready").length;
  const assigned = domain.owners.length ? own.length : 0;
  const mismatch = ownerCountMismatch(domain);
  return (
    <Card className="flex flex-col gap-4 p-5" aria-label={`Domain inspector: ${domain.label}`}>
      <div>
        <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">Domain inspector</p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <h2 className="text-[20px] font-bold text-navy-950 dark:text-white">
            <span className="mr-2 text-gold-600">{domain.number}</span>
            {domain.label}
          </h2>
          {domain.release.blocked ? <Badge tone="danger">Release blocked</Badge> : <Badge tone="success">Active</Badge>}
        </div>
        <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{domain.description}</p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Services", own.length, false],
          ["Assigned", assigned, false],
          ["Unassigned", own.length - assigned, own.length - assigned > 0],
          ["Live now", monitored.length ? `${ready}/${monitored.length}` : "—", false],
        ].map(([label, value, bad]) => (
          <div key={label as string} className={cn("rounded-lg border p-3", bad ? "border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/5" : "border-slate-200 dark:border-slate-800")}>
            <p className={cn("text-[20px] font-bold", bad ? "text-rose-600" : "text-navy-950 dark:text-white")}>{value}</p>
            <p className="text-[11px] text-slate-500">{label}</p>
          </div>
        ))}
      </div>

      <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-[13px]">
        <dt className="text-slate-500">Owners</dt>
        <dd>
          <OwnerLine domain={domain} />
        </dd>
        <dt className="text-slate-500">Console pages</dt>
        <dd className="flex flex-wrap gap-1.5">
          {domain.pages.map((p) => (
            <Link key={p.href} href={p.href} className="rounded-md bg-gold-50 px-2 py-0.5 text-[12px] font-medium text-gold-800 hover:bg-gold-100 dark:bg-gold-500/10 dark:text-gold-300">
              {p.label}
            </Link>
          ))}
        </dd>
      </dl>

      {(domain.gap || mismatch) && (
        <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-[12px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{[domain.gap, mismatch].filter(Boolean).join(" ")}</span>
        </p>
      )}

      {domain.release.blocked && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 dark:border-rose-500/30 dark:bg-rose-500/5">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-rose-700 dark:text-rose-400">
            <ShieldAlert className="h-4 w-4" /> Action required before release
          </p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[12px] text-rose-700 dark:text-rose-300">
            {domain.release.actions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between">
          <h3 className="text-[14px] font-semibold text-navy-950 dark:text-slate-100">Services in this domain</h3>
          <Link href={href(q, { tab: "services", domain: domain.key })} className="inline-flex items-center gap-1 text-[12px] font-semibold text-navy-700 hover:underline dark:text-navy-300">
            Open in register <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <ServiceRows services={own} compact />
      </div>
    </Card>
  );
}

// ── service register ─────────────────────────────────────────────────────────

function ownerText(s: RegisterService): { text: string; tone: string } {
  switch (s.ownerConfirmation) {
    case "confirmed":
      return { text: s.owner!, tone: "text-navy-900 dark:text-slate-100" };
    case "split":
      return { text: "Unconfirmed (domain split)", tone: "text-amber-700 dark:text-amber-400" };
    case "unassigned":
      return { text: "Unassigned", tone: "text-rose-600" };
  }
}

function ServiceRows({ services, compact = false }: { services: RegisterService[]; compact?: boolean }) {
  if (services.length === 0) {
    return <p className="mt-3 rounded-lg border border-dashed border-slate-300 p-4 text-center text-[13px] text-slate-500 dark:border-slate-700">No service matches these filters.</p>;
  }
  return (
    <div className="mt-2 overflow-x-auto">
      {/* The inspector's panel is narrow: there the table fits it instead of scrolling the Status column out of view. */}
      <table className={cn("w-full text-left text-[12px]", !compact && "min-w-[36rem]")}>
        <thead className="text-[11px] uppercase tracking-wide text-slate-500">
          <tr className="border-b border-slate-200 dark:border-slate-800">
            <th className="py-2 pr-3 font-semibold">Service</th>
            {!compact && <th className="py-2 pr-3 font-semibold">Domain</th>}
            <th className="py-2 pr-3 font-semibold">Port</th>
            <th className="py-2 pr-3 font-semibold">Owner</th>
            <th className="py-2 font-semibold">Status</th>
          </tr>
        </thead>
        <tbody>
          {services.map((s) => {
            const o = ownerText(s);
            const st = STATUS_VIEW[s.state];
            const detail = s.state === "not-ready" ? `HTTP ${s.httpStatus ?? "?"}${s.reason ? ` · ${s.reason}` : ""}` : s.state === "unreachable" ? s.reason : s.state === "unconfigured" ? "The console has no address for this service" : s.state === "not-deployed" || s.state === "config-required" ? s.reason : s.latencyMs != null ? `${s.latencyMs} ms` : undefined;
            return (
              <tr key={s.service} className="border-b border-slate-100 last:border-0 dark:border-slate-800/60">
                <td className="py-2 pr-3">
                  <p className={cn("font-mono font-semibold text-navy-950 dark:text-slate-100", compact ? "break-all text-[11px]" : "text-[12px]")}>{s.service}</p>
                  {!compact && <p className="text-[11px] text-slate-500">{s.label}</p>}
                </td>
                {!compact && (
                  <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                    <span className="mr-1 font-semibold text-gold-600">{s.domainNumber}</span>
                    {s.domainLabel}
                  </td>
                )}
                <td className="py-2 pr-3 font-mono text-slate-600 dark:text-slate-300" title={s.sharedWith.length ? `Same address as ${s.sharedWith.join(", ")}` : undefined}>
                  {s.port ?? "—"}
                  {s.sharedWith.length > 0 && <span className="ml-1 text-amber-600">shared</span>}
                </td>
                <td className={cn("py-2 pr-3 font-medium", o.tone)}>{o.text}</td>
                <td className="py-2" title={detail}>
                  <Badge tone={st.tone} dot className="whitespace-nowrap">
                    {st.label}
                  </Badge>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The register's filters applied to the services. */
export function filterServices(q: CenterQuery, services: RegisterService[]): RegisterService[] {
  const needle = q.q?.toLowerCase();
  return services.filter((s) => {
    if (q.domain && s.domainKey !== q.domain) return false;
    if (q.status && s.state !== q.status) return false;
    if (q.owner === "unassigned" && s.ownerConfirmation !== "unassigned") return false;
    if (q.owner === "split" && s.ownerConfirmation !== "split") return false;
    if (q.owner && q.owner !== "unassigned" && q.owner !== "split" && s.owner !== q.owner) return false;
    if (needle) {
      const hay = [s.service, s.label, s.domainLabel, s.owner ?? "", s.port?.toString() ?? ""].join(" ").toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
}

export function ServiceRegister({ q, domains, services }: { q: CenterQuery; domains: RegisterDomain[]; services: RegisterService[] }) {
  const shown = filterServices(q, services);
  const filtered = Boolean(q.domain || q.status || q.owner || q.q);
  return (
    <Card className="p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className={H2}>Service register</h2>
          <p className={SUB}>
            Showing {shown.length} of {services.length} services · status is a readiness probe taken when this page loaded
          </p>
        </div>
        <form action={BASE} method="get" className="flex flex-wrap items-center gap-2">
          {carried(q, ["q", "domain", "status", "owner"]).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <span className="relative inline-flex">
            <LiveSearchInput
              name="q"
              defaultValue={q.q ?? ""}
              placeholder="Search service, domain, owner, port"
              aria-label="Search services"
              className="h-9 w-64 rounded-lg border border-slate-300 bg-white px-3 text-[13px] outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-500/20 dark:border-slate-700 dark:bg-slate-900"
            />
          </span>
          <FilterSelect name="domain" defaultValue={q.domain ?? ""} aria-label="Domain" options={[["", "All domains"], ...domains.map((d) => [d.key, `${d.number} · ${d.label}`] as const)]} />
          <FilterSelect
            name="status"
            defaultValue={q.status ?? ""}
            aria-label="Status"
            options={[["", "All statuses"], ...(Object.entries(STATUS_VIEW).map(([k, v]) => [k, v.label] as const))]}
          />
          <FilterSelect
            name="owner"
            defaultValue={q.owner ?? ""}
            aria-label="Owner"
            options={[["", "All owners"], ["Shashi", "Shashi"], ["Rohit", "Rohit"], ["Vasu", "Vasu"], ["split", "Unconfirmed (split)"], ["unassigned", "Unassigned"]]}
          />
          <button type="submit" className="h-9 rounded-lg bg-navy-900 px-3 text-[13px] font-semibold text-white hover:bg-navy-800 dark:bg-navy-600">
            Apply
          </button>
          {filtered && (
            <Link href={href({ tab: "services" })} className="text-[12px] font-semibold text-slate-500 hover:text-navy-900">
              Clear filters
            </Link>
          )}
        </form>
      </div>
      <ServiceRows services={shown} />
    </Card>
  );
}

// ── ownership & status ───────────────────────────────────────────────────────

export function Ownership({ domains, services, summary }: { domains: RegisterDomain[]; services: RegisterService[]; summary: RegisterSummary }) {
  const split = services.filter((s) => s.ownerConfirmation === "split");
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
      <Card className="p-5">
        <h2 className={H2}>Ownership by engineer</h2>
        <p className={SUB}>Services each engineer holds, by domain, from the design&apos;s ownership register.</p>
        <div className="mt-4 space-y-3">
          {summary.owners.map((o) => (
            <div key={o.name} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <p className="text-[14px] font-semibold text-navy-950 dark:text-slate-100">{o.name}</p>
                <Link href={href({ tab: "services", owner: o.name })} className="text-[13px] font-semibold text-navy-700 hover:underline dark:text-navy-300">
                  {o.services} services · {pct(o.services, summary.services)}
                </Link>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div className="h-full rounded-full bg-gold-500" style={{ width: pct(o.services, summary.services) }} />
              </div>
              <p className="mt-2 text-[12px] text-slate-500">
                Domains: {o.domains.map((n) => `${n} ${domains.find((d) => d.number === n)?.label ?? ""}`).join(" · ")}
              </p>
            </div>
          ))}
          <div className="rounded-lg border border-rose-200 bg-rose-50/60 p-3 dark:border-rose-500/30 dark:bg-rose-500/5">
            <div className="flex items-center justify-between">
              <p className="text-[14px] font-semibold text-rose-700 dark:text-rose-400">Unassigned</p>
              <Link href={href({ tab: "services", owner: "unassigned" })} className="text-[13px] font-semibold text-rose-700 hover:underline dark:text-rose-400">
                {summary.unassigned} services · {pct(summary.unassigned, summary.services)}
              </Link>
            </div>
          </div>
        </div>
      </Card>
      <div className="space-y-4">
        <Card className="p-5">
          <h2 className={H2}>Shared ports</h2>
          <p className={SUB}>Registry ports used by more than one service: only one of each pair can run locally without an override.</p>
          {summary.sharedPorts.length === 0 ? (
            <p className="mt-3 text-[13px] text-slate-500">None.</p>
          ) : (
            <ul className="mt-3 space-y-1.5 text-[12px]">
              {summary.sharedPorts.map((p) => (
                <li key={p.port}>
                  <span className="mr-2 font-mono font-semibold text-amber-700 dark:text-amber-400">{p.port}</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">{p.services.join(", ")}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {split.length > 0 && (
          <Card className="p-5">
            <h2 className={H2}>Owner not confirmed</h2>
            <p className={SUB}>The design splits these services&apos; domain between engineers without naming which service is whose.</p>
            <ul className="mt-3 space-y-1 font-mono text-[12px] text-amber-800 dark:text-amber-300">
              {split.map((s) => (
                <li key={s.service}>{s.service}</li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
