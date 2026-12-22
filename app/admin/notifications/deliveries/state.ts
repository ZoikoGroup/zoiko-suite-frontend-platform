// What every form of the communications operations console gets back: what
// happened, in words, the ids worth keeping, and where to go next.

export type OpsState = {
  /** done: written. unchanged: replayed, nothing new. refused: the service said no. error: it could not answer. */
  status: "idle" | "done" | "unchanged" | "refused" | "error";
  message: string;
  details?: { label: string; value: string }[];
  link?: { href: string; label: string };
  /** A rendered preview (subject + body) to show under the form. */
  preview?: { subject: string; body: string; hash: string };
};

export const OPS_IDLE: OpsState = { status: "idle", message: "" };
