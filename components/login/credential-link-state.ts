/** What the /activate and /reset-password form shows after a submit. */
export type LinkState = {
  status: "idle" | "done" | "error" | "expired";
  message?: string;
  /** The account the link belonged to, once redeemed. */
  email?: string;
};

export const LINK_IDLE: LinkState = { status: "idle" };
