// Reading the voter population from the registers into a resolution's roster snapshots (board-resolutions-svc,
// which asks corporate-actions-svc). Same command shape as lib/register-commands.ts and the same Server Action.
//
// A sync only records an attempt with its provenance; it changes nothing about the resolution. Opening voting is what
// freezes a snapshot. The honest outcomes the service gives are shown as they are: NOT_CONFIGURED when no register is
// wired in (nothing is recorded), and NOT_CHECKED when the register could not be read (the failed attempt is recorded
// and can never open voting). The person-to-principal identity mapping stays UNVERIFIED in every case.
//
// Pure data. The type import is erased, so there is no import cycle with register-commands.ts.

import type { Command } from "@/lib/register-commands";

export const ROSTER_INCLUDES = ["DIRECTORS", "VOTING_SHAREHOLDERS"] as const;

export const LEGAL_ROSTER_COMMANDS: readonly Command[] = [
  { key: "resolution_roster_sync", kind: "resolution", when: ["DRAFT", "PROPOSED"], title: "Read the voter roster from the registers", service: "boardResolutions", path: "/v1/resolutions/{id}/roster-sync", done: "Roster read from the registers and recorded as a snapshot.",
    description: "Reads who may vote, as of a date, from the director and shareholder registers and records the result as a snapshot with where it came from. It does not change the resolution; opening voting is what freezes a snapshot. If no register is connected nothing is recorded, and if the register cannot be read the failed attempt is recorded and cannot be used to open voting. Holders are carried as register ids: the link from a person to a signed-in user is UNVERIFIED.",
    fields: [{ name: "include", label: "Registers", kind: "list", placeholder: "DIRECTORS VOTING_SHAREHOLDERS", hint: "DIRECTORS, VOTING_SHAREHOLDERS or both, separated by a space. Left empty it reads the directors only." },
      { name: "as_of", label: "As of", kind: "date", hint: "The date the population is read as of. Left empty it is today (UTC)." }] },
];

/** What the sync's answer means, where it is not a plain success. */
export function describeRosterResult(key: string, data: unknown): { status: "ok" | "error"; message: string } | null {
  if (key !== "resolution_roster_sync" || !data || typeof data !== "object") return null;
  const d = data as { status?: unknown; message?: unknown; snapshot?: { voter_count?: unknown; entries?: unknown[]; roster_hash?: unknown } };
  if (d.status === "NOT_CONFIGURED") return { status: "error", message: `NOT_CONFIGURED: no register is connected, so nothing was recorded. ${typeof d.message === "string" ? d.message : ""}`.trim() };
  if (d.status === "REGISTER" && d.snapshot) {
    const n = Array.isArray(d.snapshot.entries) ? d.snapshot.entries.length : 0;
    return { status: "ok", message: `Roster recorded: ${n} ${n === 1 ? "entry" : "entries"} read from the registers. People are carried as register ids; their link to a signed-in user is UNVERIFIED.` };
  }
  return null;
}
