// The incident brief: what an operator would paste into a ticket about a
// domain — its probes, the alerts on its services, and when they were read.
//
// The platform has no incident store. exception-escalation-svc accepts only
// compliance exceptions (MISSED_DEADLINE … DATA_QUALITY, linked to an
// OBLIGATION, FILING, POLICY or CONTRACT), so a service outage cannot be filed
// there without misnaming it. The brief is the honest substitute: a record of
// what was observed, to hand to whoever runs the platform.

import type { DomainReading } from "@/lib/api/domain-health";
import type { AlertPriority, FiringAlert } from "@/lib/api/prometheus";

export function briefPriority(domain: DomainReading, alerts: FiringAlert[]): AlertPriority {
  if (domain.state === "unavailable" || alerts.some((a) => a.priority === "P1" && a.state === "firing")) return "P1";
  if (domain.state === "degraded" || alerts.some((a) => a.priority === "P2" && a.state === "firing")) return "P2";
  return "P3";
}

/** Alerts whose service belongs to this domain. */
export function alertsFor(domain: DomainReading, alerts: FiringAlert[]): FiringAlert[] {
  const services = new Set(domain.probes.map((p) => p.service));
  return alerts.filter((a) => a.service && services.has(a.service));
}

export function incidentBrief(domain: DomainReading, alerts: FiringAlert[] | null, checkedAt: string): string {
  const own = alerts ? alertsFor(domain, alerts) : [];
  const priority = briefPriority(domain, own);
  const failing = domain.probes.filter((p) => p.state === "unreachable" || p.state === "not-ready");
  const lines = [
    `# ${priority} · ${domain.label}: ${domain.condition}`,
    "",
    `Observed: ${checkedAt.replace("T", " ").slice(0, 19)} UTC (live /readyz probes)`,
    `Domain state: ${domain.state} · ${domain.ready} of ${domain.monitored} monitored services ready`,
    "",
    "## Services not ready",
    ...(failing.length
      ? failing.map(
          (p) =>
            `- ${p.service} (${p.label}): ${p.state === "unreachable" ? `unreachable — ${p.reason ?? "no answer"}` : `HTTP ${p.httpStatus ?? "?"}${p.reason ? ` — ${p.reason}` : ""}`} · ${p.url ?? ""}`,
        )
      : ["- None"]),
    "",
    "## Active alerts on this domain's services",
    ...(alerts === null
      ? ["- Prometheus could not be read; alert state unknown"]
      : own.length
        ? own.map((a) => `- ${a.priority} ${a.name} (${a.state}${a.activeAt ? ` since ${a.activeAt}` : ""}): ${a.summary}`)
        : ["- None"]),
    "",
    "## Not probed (no address in the console)",
    ...(domain.probes.some((p) => p.state === "unconfigured")
      ? domain.probes.filter((p) => p.state === "unconfigured").map((p) => `- ${p.service}`)
      : ["- None"]),
  ];
  return lines.join("\n") + "\n";
}
