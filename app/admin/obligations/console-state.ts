// Shared contract between the Obligations console's Server Actions and the
// forms that call them. One shape for every command: what happened, in words,
// and the facts worth keeping (ids, versions).

export type CommandState = {
  /** done: written. unchanged: accepted, nothing differed. refused: the service said no (by rule or grant). error: it could not answer. */
  status: "idle" | "done" | "unchanged" | "refused" | "error";
  message: string;
  details?: { label: string; value: string }[];
  /** The obligation the command created or changed, for a follow-up link. */
  obligationId?: string;
  /** Where to go next (the new version, the record raised). */
  link?: { href: string; label: string };
};

export const IDLE: CommandState = { status: "idle", message: "" };
