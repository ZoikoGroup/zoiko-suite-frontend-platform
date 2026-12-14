// Tasks & Approvals: the reads one render needs. Everything a reader can
// change lives in the URL (lib/my-work-tasks.ts), so the page renders on the
// server with no client state.
//
// The three lists come from GET /v1/workflows/mine, which chooses rows by the
// caller's part in them — so an ordinary approver sees their own queue with
// no tenant-wide WORKFLOW_READ grant. Names (people, entities, routes) come
// from the Workflows console's directory, which degrades to short ids when a
// directory read is refused. Access requests (authorization-svc) are only
// counted, for the banner: they are decided in the Authorization console.

import type { SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import { listMyWork, type MyWorkItem, type MyWorkView } from "@/lib/api/workflow";
import { approvalItems, loadRegisters } from "@/lib/authz-inbox";
import { loadDirectory, titleOf, type Directory } from "@/components/admin/workflow/console/data";
import { buildRow, businessHorizon, dueSoonBusinessDays, type Names, type TaskRow } from "@/lib/my-work-tasks";

export type ViewRead = { rows: TaskRow[]; error: ApiError | null; truncated: boolean };

export type Inbox = {
  decide: ViewRead;
  requested: ViewRead;
  history: ViewRead;
  dir: Directory;
  names: Names;
  /** Access requests waiting on the caller in authorization-svc, or null when they could not be counted. */
  accessWaiting: number | null;
  asOf: string;
  now: number;
  horizonDays: number;
};

export async function loadInbox(identity: SessionIdentity): Promise<Inbox> {
  const read = (view: MyWorkView) => listMyWork(identity, view);
  const [decide, requested, decided, directory, registers] = await Promise.all([
    read("decide"),
    read("requested"),
    read("decided"),
    loadDirectory(identity),
    loadRegisters(identity).catch(() => null),
  ]);
  const { dir } = directory;
  const names: Names = {
    title: (item: MyWorkItem) => titleOf(item, dir),
    person: (id) => dir.name(id),
    entity: (id) => dir.entity(id),
  };

  const now = Date.now();
  const horizonDays = dueSoonBusinessDays();
  const horizon = businessHorizon(now, horizonDays);
  const settle = (r: Awaited<ReturnType<typeof read>>): ViewRead =>
    r.ok
      ? { rows: r.data.records.map((item) => buildRow(item, names, now, horizon)), error: null, truncated: !!r.data.truncated }
      : { rows: [], error: r.error, truncated: false };

  const accessWaiting =
    registers && !registers.problem ? approvalItems(registers, identity.principalId).filter((a) => !a.notYours).length : null;

  return {
    decide: settle(decide),
    requested: settle(requested),
    history: settle(decided),
    dir,
    names,
    accessWaiting,
    asOf: (decide.ok && decide.data.as_of) || new Date(now).toISOString(),
    now,
    horizonDays,
  };
}
