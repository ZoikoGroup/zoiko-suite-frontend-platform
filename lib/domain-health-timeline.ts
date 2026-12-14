// Row order of the Domain Health availability timeline: the services not
// running now on top, whatever their domain, so what needs attention is seen
// first; then the running ones. Within each group, least available first.
//
// "Running" is the live /readyz probe the rest of the page reads (the
// registry's "3 of 9 ready"), so the timeline and the registry agree. A
// scraped job the page does not probe falls back to Prometheus's last scrape.

import type { ServiceHistory } from "./api/prometheus";

function meanOf(values: (number | null)[]): number | null {
  const seen = values.filter((v): v is number => v !== null);
  return seen.length ? seen.reduce((a, b) => a + b, 0) / seen.length : null;
}

/**
 * Every service the page probes gets a row, not only the jobs Prometheus
 * scrapes. A service with no scrape has no history: its row is all "no
 * samples", never drawn as up. Scraped jobs the page does not probe stay.
 *
 * @param services Services the page probes live, in any order.
 * @param buckets How many history buckets each row holds.
 */
export function everyService(series: ServiceHistory[], services: readonly string[], buckets: number): ServiceHistory[] {
  const out = [...series];
  const seen = new Set(series.map((s) => s.job));
  for (const job of services) {
    if (seen.has(job)) continue;
    seen.add(job);
    out.push({ job, values: Array(buckets).fill(null), target: null });
  }
  return out;
}

/**
 * @param ready Services whose live probe answered ready.
 * @param probed Services the page probes live.
 */
export function downFirst(series: ServiceHistory[], ready: ReadonlySet<string>, probed: ReadonlySet<string>): ServiceHistory[] {
  const running = (s: ServiceHistory) => (probed.has(s.job) ? ready.has(s.job) : s.target?.health === "up");
  return [...series].sort(
    (a, b) =>
      Number(running(a)) - Number(running(b)) ||
      (meanOf(a.values) ?? -1) - (meanOf(b.values) ?? -1) ||
      a.job.localeCompare(b.job),
  );
}
