import type { R2Outcome } from "@/lib/legal-r2-fe1-commands";

export type R2State =
  | { status: "idle" }
  | { status: "ok"; message: string; confirmed: boolean }
  | { status: Exclude<R2Outcome, "ok">; message: string; code: string };

export const R2_IDLE: R2State = { status: "idle" };
