// Prometheus reads for the Domain Health console: availability history per
// scraped service, and the alerts its rules are firing.
//
// Prometheus is the backend's own (deployments/prometheus.yml, rules in
// deployments/prometheus-rules.yml). It scrapes each instrumented service's
// /metrics every 15 s, and each scrape runs the service's /readyz and records
// it as `readiness_up` — so history here is the same signal the live /readyz
// probes read, kept over time. Services Prometheus does not scrape have no
// history; the page says so rather than drawing them green.
//
// Server-only: the browser never holds this address.

export const PROMETHEUS_URL = (process.env.ZOIKO_PROMETHEUS_URL ?? "http://127.0.0.1:9090").replace(/\/$/, "");

const TIMEOUT_MS = 2500;

export type PromResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function promGet<T>(path: string, params: Record<string, string> = {}): Promise<PromResult<T>> {
  const url = new URL(`${PROMETHEUS_URL}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    const body = (await res.json().catch(() => null)) as { status?: string; data?: T; error?: string } | null;
    if (!res.ok || body?.status !== "success") {
      return { ok: false, error: `Prometheus answered HTTP ${res.status}${body?.error ? `: ${body.error}` : ""}` };
    }
    return { ok: true, data: body.data as T };
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      ok: false,
      error: timedOut ? `Prometheus at ${PROMETHEUS_URL} did not answer within ${TIMEOUT_MS / 1000} s` : `Prometheus at ${PROMETHEUS_URL} could not be reached`,
    };
  }
}

// ── availability history ─────────────────────────────────────────────────────

export const HISTORY_RANGES = {
  "24h": { label: "Last 24 hours", view: "24-hour view", buckets: 24, stepSec: 3600, resolution: "1m", tick: 4 },
  "7d": { label: "Last 7 days", view: "7-day view", buckets: 28, stepSec: 6 * 3600, resolution: "5m", tick: 4 },
} as const;

export type HistoryRange = keyof typeof HISTORY_RANGES;

export function historyRangeOf(value: string | undefined): HistoryRange {
  return value === "7d" ? "7d" : "24h";
}

export type ScrapeTarget = {
  job: string;
  health: "up" | "down" | "unknown";
  lastError: string;
  lastScrape: string | null;
};

export type ServiceHistory = {
  job: string;
  /** Fraction of each bucket the service was scraped and ready (0–1), or null with no samples. */
  values: (number | null)[];
  target: ScrapeTarget | null;
};

export type AvailabilityHistory = {
  range: HistoryRange;
  /** Each bucket's start, epoch seconds. The last bucket is the current, partial one. */
  starts: number[];
  stepSec: number;
  series: ServiceHistory[];
};

type Matrix = { resultType: "matrix"; result: { metric: Record<string, string>; values: [number, string][] }[] };
type Targets = {
  activeTargets: { labels: Record<string, string>; health: string; lastError: string; lastScrape: string }[];
};

/**
 * Per scraped job, the share of each bucket it was both scraped (`up`) and
 * ready (`readiness_up`, where the service exports it). A failed scrape counts
 * as not ready: a service Prometheus cannot reach cannot be used either.
 */
export async function availabilityHistory(range: HistoryRange): Promise<PromResult<AvailabilityHistory>> {
  const { buckets, stepSec, resolution } = HISTORY_RANGES[range];
  const now = Math.floor(Date.now() / 1000);
  const lastStart = Math.floor(now / stepSec) * stepSec;
  const starts = Array.from({ length: buckets }, (_, i) => lastStart - (buckets - 1 - i) * stepSec);

  // Evaluated at each bucket's end; the last end is in the future, so its
  // window holds only the part of the bucket that has passed.
  const signal = "min by (job) (up) * on (job) (max by (job) (readiness_up) or max by (job) (up))";
  const query = `avg_over_time((${signal})[${stepSec}s:${resolution}])`;

  const [matrix, targets] = await Promise.all([
    promGet<Matrix>("/api/v1/query_range", {
      query,
      start: String(starts[0] + stepSec),
      end: String(lastStart + stepSec),
      step: `${stepSec}s`,
    }),
    promGet<Targets>("/api/v1/targets", { state: "active" }),
  ]);
  if (!matrix.ok) return matrix;

  const byJob = new Map<string, ScrapeTarget>();
  if (targets.ok) {
    for (const t of targets.data.activeTargets) {
      const job = t.labels.job;
      if (!job) continue;
      byJob.set(job, {
        job,
        health: t.health === "up" || t.health === "down" ? t.health : "unknown",
        lastError: t.lastError,
        lastScrape: t.lastScrape && !t.lastScrape.startsWith("0001") ? t.lastScrape : null,
      });
    }
  }

  const series = new Map<string, ServiceHistory>();
  for (const r of matrix.data.result) {
    const job = r.metric.job;
    if (!job) continue;
    const values: (number | null)[] = Array(buckets).fill(null);
    for (const [t, v] of r.values) {
      const i = Math.round((t - stepSec - starts[0]) / stepSec);
      const n = Number(v);
      if (i >= 0 && i < buckets && Number.isFinite(n)) values[i] = Math.max(0, Math.min(1, n));
    }
    series.set(job, { job, values, target: byJob.get(job) ?? null });
  }
  // A job scraped but with no samples in the window still gets a row.
  for (const [job, target] of byJob) {
    if (!series.has(job)) series.set(job, { job, values: Array(buckets).fill(null), target });
  }

  return { ok: true, data: { range, starts, stepSec, series: [...series.values()] } };
}

// ── alerts ───────────────────────────────────────────────────────────────────

export type AlertPriority = "P1" | "P2" | "P3";

export type FiringAlert = {
  name: string;
  /** The rule's severity label: page, ticket, info. */
  severity: string;
  priority: AlertPriority;
  state: "firing" | "pending";
  /** The service the alert is about (its `service` or `job` label). */
  service: string | null;
  summary: string;
  description: string;
  activeAt: string | null;
  labels: Record<string, string>;
};

type Alerts = {
  alerts: {
    labels: Record<string, string>;
    annotations: Record<string, string>;
    state: string;
    activeAt?: string;
  }[];
};

/**
 * page → P1 (someone now), ticket → P2 (someone soon), anything else → P3 (review).
 * The rules file also says critical, warning and warn for the first two.
 */
export function priorityOf(severity: string): AlertPriority {
  if (severity === "page" || severity === "critical") return "P1";
  if (severity === "ticket" || severity === "warning" || severity === "warn") return "P2";
  return "P3";
}

/** The alerts Prometheus is evaluating as firing or pending, most urgent first. */
export async function activeAlerts(): Promise<PromResult<FiringAlert[]>> {
  const res = await promGet<Alerts>("/api/v1/alerts");
  if (!res.ok) return res;
  const alerts = res.data.alerts
    .filter((a) => a.state === "firing" || a.state === "pending")
    .map((a): FiringAlert => {
      const severity = a.labels.severity ?? "none";
      return {
        name: a.labels.alertname ?? "Unnamed alert",
        severity,
        priority: priorityOf(severity),
        state: a.state as "firing" | "pending",
        service: a.labels.service ?? a.labels.job ?? null,
        summary: a.annotations.summary ?? a.labels.alertname ?? "Alert",
        description: a.annotations.description ?? "",
        activeAt: a.activeAt && !a.activeAt.startsWith("0001") ? a.activeAt : null,
        labels: a.labels,
      };
    });
  const rank = (a: FiringAlert) => (a.state === "firing" ? 0 : 3) + Number(a.priority.slice(1));
  alerts.sort((a, b) => rank(a) - rank(b) || (a.activeAt ?? "").localeCompare(b.activeAt ?? ""));
  return { ok: true, data: alerts };
}
