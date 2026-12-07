import type { ChecklistStatus } from "@/lib/hr-console";

/** How a checklist or preview line is shown. Never colour alone: each has a mark. */
export const CHECK_TONE: Record<
  ChecklistStatus,
  "warning" | "success" | "neutral"
> = {
  attention: "warning",
  clear: "success",
  not_read: "neutral",
};
export const CHECK_MARK: Record<ChecklistStatus, string> = {
  attention: "▲",
  clear: "✓",
  not_read: "–",
};
