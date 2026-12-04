// Shared contract between audit-events Server Actions and the components that
// call them.
//
// Lives outside actions.ts because "use server" files may only export async
// functions — the initial-state constants cannot live there.

/** Outcome of triggering a chain verification. */
export type VerifyChainState = {
  status: "idle" | "verified" | "compromised" | "error";
  message: string;
  checkedEvents?: number;
  verifiedAt?: string;
};

export const IDLE_VERIFY_STATE: VerifyChainState = { status: "idle", message: "" };

// The evidence-export dialogs share the Authorization console's result shape, so
// every dialog (reason, step-up retry, result in words) behaves the same way.
export type { AuthzResult as ExportRequestResult } from "@/app/admin/authorization/state";
