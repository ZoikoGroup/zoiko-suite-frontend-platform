// Shared contract between the Secret Vault console's Server Actions
// (console-actions.ts) and the dialog that shows an emergency retrieval.

/**
 * Emergency retrieval's answer. `material` is the raw value, decoded, handed to
 * the one person who asked: the dialog keeps it in memory only, masked until
 * revealed, and drops it when it closes. Never logged, cached or stored.
 */
export type EmergencyResult = {
  status: "idle" | "done" | "refused" | "error" | "signin";
  message: string;
  material?: string;
  path?: string;
};

export const EMERGENCY_IDLE: EmergencyResult = { status: "idle", message: "" };
