// Colours of the Obligations console. The donut's five source groups are a
// categorical set (each slice is also labelled with its name and count); the
// KPI lines and chips are status colours (red overdue, amber due soon, green
// on track). Light and dark steps are set once on a wrapper.

export const OB_VARS =
  "[--ob-blue:#2563eb] [--ob-amber:#f5b301] [--ob-green:#16a34a] [--ob-purple:#7c5cdb] [--ob-grey:#b8c0cc] [--ob-red:#e5484d] " +
  "dark:[--ob-blue:#60a5fa] dark:[--ob-amber:#fbbf24] dark:[--ob-green:#22c55e] dark:[--ob-purple:#a78bfa] dark:[--ob-grey:#64748b] dark:[--ob-red:#f87171]";

export const C = {
  blue: "var(--ob-blue)",
  amber: "var(--ob-amber)",
  green: "var(--ob-green)",
  purple: "var(--ob-purple)",
  grey: "var(--ob-grey)",
  red: "var(--ob-red)",
} as const;

export const SOURCE_COLOR = {
  regulatory: C.blue,
  contractual: C.amber,
  internal: C.green,
  licensing: C.purple,
  other: C.grey,
} as const;
