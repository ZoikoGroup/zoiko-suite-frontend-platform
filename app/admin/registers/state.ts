export type CommandState =
  | { status: "idle" }
  | { status: "ok"; message: string }
  | { status: "error" | "refused" | "unauthorized" | "conflict"; message: string };

export const IDLE: CommandState = { status: "idle" };
