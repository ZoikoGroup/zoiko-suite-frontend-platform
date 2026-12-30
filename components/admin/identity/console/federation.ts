// Federation tab wording, kept pure so it is tested (14 Dec 2026). A connection's own status does not say
// everything: a connection whose only version was rejected stays PENDING_APPROVAL in the service, and an
// active connection can carry a newer version awaiting approval or rejected. latest_version_status (from
// the list) tells those apart.

export type Tone = "success" | "warning" | "danger" | "neutral" | "info";

type ConnectionLike = {
  status: string;
  active_version: number | null;
  latest_version: number;
  latest_version_status?: string;
};

const BASE: Record<string, { label: string; tone: Tone }> = {
  ACTIVE: { label: "Active", tone: "success" },
  PENDING_APPROVAL: { label: "Awaiting approval", tone: "warning" },
  DEGRADED: { label: "Keys stale", tone: "danger" },
  SUSPENDED: { label: "Suspended", tone: "warning" },
  REVOKED: { label: "Revoked", tone: "neutral" },
};

/** The status chip, plus a note when a newer version than the approved one is pending or was rejected. */
export function connectionState(c: ConnectionLike): { label: string; tone: Tone; change?: string } {
  if (c.status === "PENDING_APPROVAL" && c.active_version == null && c.latest_version_status === "REJECTED") {
    return { label: "Rejected", tone: "neutral" };
  }
  const base = BASE[c.status] ?? { label: c.status.replaceAll("_", " ").toLowerCase(), tone: "neutral" as Tone };
  if (c.status !== "PENDING_APPROVAL" && c.status !== "REVOKED" && c.latest_version > (c.active_version ?? 0)) {
    if (c.latest_version_status === "PENDING_APPROVAL") return { ...base, change: `v${c.latest_version} awaiting approval` };
    if (c.latest_version_status === "REJECTED") return { ...base, change: `v${c.latest_version} rejected` };
  }
  return base;
}

/** A person's name from the loaded people, or the id itself (a service principal, or someone not loaded). */
export function nameOf(people: Map<string, string>, id: string | undefined): string {
  if (!id) return "—";
  return people.get(id) ?? id;
}
