// Notifications & Communications: the pure parts of the inbox — one message
// per notice (its in-app and email copies grouped), the category, priority and
// "what to do" of each, the tab and filter rules, the KPI counts, the channel
// health figures and the audit receipt. No I/O here, so it is unit-tested on
// its own (lib/notification-inbox.test.ts); the page loads the data
// (components/admin/notifications/console/data.ts).
//
// notification-svc stores no priority or category. Both are read from what a
// notice IS — its source event type and communication class — by the fixed
// rules below, and the page says so where they appear. Nothing is invented:
// every count is a count of rows this page lists.

import type { DeliveryAttempt, Notification } from "@/lib/api/notifications";
import { isQuietHold, isRecipientMute, storedStatusOf } from "./notification-status";

export const BASE = "/admin/notifications";

export type Query = Record<string, string | undefined>;

/** Rows per page: the mock lists seven. */
export const PAGE_SIZE = 7;

/** Channel health and delivery exceptions look at this many recent days. */
export const HEALTH_WINDOW_DAYS = 30;

/** Copies of one notice sent on different channels land within this window. */
const SAME_NOTICE_MS = 2 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── categories, priorities, kinds ───────────────────────────────────────────

export type Category = "security" | "governance" | "operations" | "finance";
export type Priority = "critical" | "high" | "normal";
/** What the reader is asked to do. */
export type Kind = "decision" | "changes" | "security" | "info";

export const CATEGORY_LABEL: Record<Category, string> = {
  security: "Security",
  governance: "Governance",
  operations: "Operations",
  finance: "Finance",
};

export const PRIORITY_LABEL: Record<Priority, string> = { critical: "Critical", high: "High", normal: "Normal" };

/** How priority is set, in one sentence the page shows beside the filter. */
export const PRIORITY_RULE =
  "Priority comes from the notice type: security notices and escalations are Critical; requests for your decision or changes are High; everything else is Normal.";

// The first part of a source event type ("workflow.approval_requested" → "workflow").
const SECURITY = new Set(["identity", "auth", "authentication", "security", "access", "authorization", "gateway", "secret", "secrets", "session", "mfa", "login", "kms", "key", "breakglass"]);
const GOVERNANCE = new Set(["workflow", "governance", "policy", "policies", "obligation", "obligations", "jurisdiction", "entity", "tenant", "evidence", "delegation", "compliance", "regulatory", "decision", "board", "approval", "exception"]);
const FINANCE = new Set(["payroll", "ar", "ap", "invoice", "payment", "payments", "tax", "ledger", "gl", "expense", "bank", "banking", "finance", "billing", "accounts", "close", "treasury", "procurement", "purchase", "vendor", "receivable", "payable"]);

function eventHead(n: Pick<Notification, "source_event_type">): string {
  return (n.source_event_type ?? "").toLowerCase().split(/[._:/-]/)[0] ?? "";
}

export function categoryOf(n: Pick<Notification, "source_event_type" | "communication_class">): Category {
  if (n.communication_class === "S0") return "security";
  const head = eventHead(n);
  if (SECURITY.has(head)) return "security";
  if (GOVERNANCE.has(head)) return "governance";
  if (FINANCE.has(head)) return "finance";
  return "operations";
}

export function kindOf(n: Pick<Notification, "source_event_type" | "communication_class">): Kind {
  const t = (n.source_event_type ?? "").toLowerCase();
  if (t.endsWith("approval_requested")) return "decision";
  if (t.endsWith("changes_requested")) return "changes";
  if (categoryOf(n) === "security") return "security";
  return "info";
}

export function priorityOf(n: Pick<Notification, "source_event_type" | "communication_class">): Priority {
  const t = (n.source_event_type ?? "").toLowerCase();
  if (categoryOf(n) === "security" || t.endsWith(".escalated")) return "critical";
  const k = kindOf(n);
  if (k === "decision" || k === "changes") return "high";
  return "normal";
}

// ── messages ────────────────────────────────────────────────────────────────

/**
 * One notice as the reader thinks of it. A sender often delivers the same
 * notice on two channels (workflow-svc sends every notice in-app AND by
 * email); those copies are one message here, and the details card lists each.
 */
export type Message = {
  /** The primary copy's notification id. */
  id: string;
  /** The in-app copy when there is one, else the first copy. */
  primary: Notification;
  /** Every channel copy, primary first. */
  copies: Notification[];
  subject: string;
  /** Plain text (an email-only copy's HTML is reduced to text). */
  body: string;
  category: Category;
  priority: Priority;
  kind: Kind;
  entityId: string;
  createdAt: number;
  /** An in-app copy the reader has not opened. Email cannot be "unread". */
  unread: boolean;
  readAt?: string;
  /** Short reference shown in the list: NT- + the last 8 hex characters of the id. */
  ref: string;
  /** Needs the reader to act and has not been opened yet. */
  action: boolean;
};

/**
 * The tail, not the head: time-ordered ids (UUIDv7) share their leading
 * timestamp digits, so notices sent minutes apart would all read the same.
 */
export function shortRef(id: string): string {
  return `NT-${id.replace(/-/g, "").slice(-8).toUpperCase()}`;
}

/** An email body is HTML; the list and the card show text. */
export function plainText(s: string | undefined): string {
  if (!s) return "";
  if (!/<[a-z!/][^>]*>/i.test(s)) return s.trim();
  return s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n\n")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const ms = (v?: string) => (v ? Date.parse(v) : NaN);

/** Group channel copies into messages, newest first. */
export function groupMessages(rows: Notification[]): Message[] {
  const sorted = [...rows].sort((a, b) => ms(b.created_at) - ms(a.created_at));
  const groups: Notification[][] = [];
  const open = new Map<string, Notification[][]>();
  for (const n of sorted) {
    const key = [n.recipient_principal_id, n.subject, n.source_event_type ?? "", n.source_reference ?? ""].join("\u0000");
    const candidates = open.get(key) ?? [];
    const t = ms(n.created_at);
    const home = candidates.find((g) => Math.abs(ms(g[0].created_at) - t) <= SAME_NOTICE_MS && !g.some((c) => c.channel === n.channel));
    if (home) home.push(n);
    else {
      const g = [n];
      groups.push(g);
      candidates.push(g);
      open.set(key, candidates);
    }
  }
  return groups.map(toMessage);
}

/**
 * An in-app copy that reached the inbox and has not been opened. A FAILED one
 * never reached it (17 Dec 2026: the recipient muted in-app for routine
 * notices), so it is not unread and there is nothing to mark.
 */
export function isUnreadCopy(c: Notification): boolean {
  return c.channel === "IN_APP" && !c.read_at && storedStatusOf(c) !== "FAILED";
}

/** How the reader's read state of a message can be described. */
export type ReadState = "read" | "unread" | "not_delivered" | "email_only";

export function readStateOf(m: Pick<Message, "copies" | "readAt">): ReadState {
  if (m.readAt) return "read";
  const inApp = m.copies.filter((c) => c.channel === "IN_APP");
  if (!inApp.length) return "email_only";
  return inApp.some((c) => storedStatusOf(c) !== "FAILED") ? "unread" : "not_delivered";
}

export const READ_TEXT: Record<ReadState, string> = {
  read: "Opened in-app",
  unread: "Not opened yet",
  not_delivered: "Not delivered in-app",
  email_only: "Email reads are not tracked",
};

function toMessage(copies: Notification[]): Message {
  const inApp = copies.find((c) => c.channel === "IN_APP");
  const primary = inApp ?? copies[0];
  const ordered = [primary, ...copies.filter((c) => c !== primary)];
  const bodySource = inApp?.body ? inApp : (copies.find((c) => c.body) ?? primary);
  const readAt = ordered.find((c) => c.channel === "IN_APP" && c.read_at)?.read_at;
  const unread = ordered.some(isUnreadCopy);
  const kind = kindOf(primary);
  return {
    id: primary.notification_id,
    primary,
    copies: ordered,
    subject: primary.subject || "(no subject)",
    body: plainText(bodySource.body),
    category: categoryOf(primary),
    priority: priorityOf(primary),
    kind,
    entityId: primary.legal_entity_id,
    createdAt: Math.min(...ordered.map((c) => ms(c.created_at)).filter((v) => !Number.isNaN(v))),
    unread,
    readAt,
    ref: shortRef(primary.notification_id),
    action: unread && (kind === "decision" || kind === "changes"),
  };
}

// ── URL state, tabs, filters ────────────────────────────────────────────────

export const TABS = [
  { key: "all", label: "All" },
  { key: "action", label: "Action Required" },
  { key: "security", label: "Security" },
  { key: "governance", label: "Governance" },
  { key: "operations", label: "Operations" },
  { key: "finance", label: "Finance" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

export const PRIORITY_FILTERS: [string, string][] = [
  ["", "All priorities"],
  ["critical", "Critical"],
  ["high", "High"],
  ["normal", "Normal"],
];

export const FILTER_KEYS = ["q", "priority", "entity", "unread"] as const;

export function href(base: Query, changes: Query = {}, path: string = BASE): string {
  const merged: Query = { ...base, ...changes };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") params.set(k, v);
  const s = params.toString();
  return s ? `${path}?${s}` : path;
}

export function tabOf(q: Query): TabKey {
  return TABS.some((t) => t.key === q.tab) ? (q.tab as TabKey) : "all";
}

export function pageOf(q: Query): number {
  return Math.max(1, Math.floor(Number(q.page) || 1));
}

export function isFiltered(q: Query): boolean {
  return FILTER_KEYS.some((k) => !!q[k]);
}

export function inTab(m: Message, tab: TabKey): boolean {
  if (tab === "all") return true;
  if (tab === "action") return m.action;
  return m.category === tab;
}

export function tabCounts(messages: Message[]): Record<TabKey, number> {
  const out = Object.fromEntries(TABS.map((t) => [t.key, 0])) as Record<TabKey, number>;
  for (const m of messages) for (const t of TABS) if (inTab(m, t.key)) out[t.key] += 1;
  return out;
}

/** The rows of one view: tab, then search, priority, entity and unread filters. */
export function rowsFor(messages: Message[], q: Query, tab: TabKey, entityName: (id: string) => string = () => ""): Message[] {
  const needle = (q.q ?? "").trim().toLowerCase();
  return messages.filter((m) => {
    if (!inTab(m, tab)) return false;
    if (q.priority && m.priority !== q.priority) return false;
    if (q.entity && m.entityId !== q.entity) return false;
    if (q.unread === "1" && !m.unread) return false;
    if (!needle) return true;
    return searchTextOf(m, entityName).includes(needle);
  });
}

/** Everything the search box matches against, lower-cased: the one rule for the server and the browser. */
export function searchTextOf(m: Message, entityName: (id: string) => string = () => ""): string {
  return [
    m.subject,
    m.body,
    m.ref,
    m.id,
    m.primary.source_event_type,
    m.primary.source_reference,
    m.primary.correlation_id,
    entityName(m.entityId),
    CATEGORY_LABEL[m.category],
  ]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
}

/**
 * What the inbox list needs of one message, small enough to send to the
 * browser (18 Dec 2026): the search box filters these on every keystroke
 * instead of waiting for the server. No copies, no delivery records, the body
 * cut to what a row can show; `search` holds the full text the server matches.
 */
export type ListItem = Pick<Message, "id" | "subject" | "category" | "priority" | "kind" | "entityId" | "createdAt" | "unread" | "ref"> & {
  body: string;
  entityName: string;
  /** In-app copies not yet opened: what "Mark visible read" marks. */
  unreadIds: string[];
  search: string;
};

const LIST_BODY_CHARS = 400;

export function toListItem(m: Message, entityName: (id: string) => string = () => ""): ListItem {
  return {
    id: m.id,
    subject: m.subject,
    body: m.body.replace(/\s+/g, " ").slice(0, LIST_BODY_CHARS),
    category: m.category,
    priority: m.priority,
    kind: m.kind,
    entityId: m.entityId,
    entityName: entityName(m.entityId),
    createdAt: m.createdAt,
    unread: m.unread,
    ref: m.ref,
    unreadIds: m.copies.filter(isUnreadCopy).map((c) => c.notification_id),
    search: searchTextOf(m, entityName),
  };
}

/** The search box's filter in the browser; same matching as `rowsFor`. */
export function searchItems<T extends Pick<ListItem, "search">>(items: T[], q: string | undefined): T[] {
  const needle = (q ?? "").trim().toLowerCase();
  return needle ? items.filter((i) => i.search.includes(needle)) : items;
}

// ── delivery state of one copy ──────────────────────────────────────────────

export type Tone = "green" | "amber" | "red" | "blue" | "slate";

export type Delivery = { key: string; label: string; tone: Tone; hint: string };

export function channelLabel(channel: string): string {
  switch (channel) {
    case "IN_APP":
      return "In-app";
    case "EMAIL":
      return "Email";
    case "WEBHOOK":
      return "Webhook";
    case "SMS":
      return "SMS";
    case "PUSH":
      return "Push";
    default:
      return channel;
  }
}

export function deliveryOf(n: Notification, now: number = Date.now()): Delivery {
  const ch = channelLabel(n.channel);
  const status = storedStatusOf(n);
  if (status === "SENT") {
    if (n.channel === "IN_APP") return { key: "delivered", label: "In-app delivered", tone: "green", hint: "Recorded in the person's inbox — that is the delivery." };
    if (n.channel === "EMAIL")
      return { key: "accepted", label: "Email accepted", tone: "green", hint: "A mail provider accepted it. That is not proof it arrived or was read." };
    return { key: "sent", label: `${ch} sent`, tone: "green", hint: "Handed over for delivery." };
  }
  if (isRecipientMute(n))
    return { key: "muted", label: `${ch} muted`, tone: "slate", hint: "The recipient muted this channel for routine notices, so it was not sent. That is their choice working, not a delivery failure." };
  if (status === "FAILED") return { key: "failed", label: `${ch} failed`, tone: "red", hint: n.failure_reason || "Delivery did not succeed." };
  if (status === "PENDING_UNKNOWN")
    return { key: "unknown", label: "Outcome unknown", tone: "amber", hint: "It was handed to the provider but the answer was lost. An operator must settle it." };
  if (status === "CANCELLED") return { key: "cancelled", label: "Cancelled", tone: "slate", hint: n.cancel_reason || "Withdrawn before it was sent." };
  if (status === "EXPIRED") return { key: "expired", label: "Expired", tone: "slate", hint: "Its send window passed before it could go out." };
  if (isQuietHold(n))
    return { key: "held", label: "Held · quiet hours", tone: "blue", hint: `A routine notice waiting for the recipient's quiet hours to end (${utcTime(n.next_attempt_at)}). Nothing failed.` };
  if (status === "PENDING" && n.next_attempt_at)
    return { key: "retrying", label: "Retrying", tone: "amber", hint: `The last attempt failed (${n.failure_reason || "no reason given"}); another is scheduled.` };
  if (status === "PENDING" && n.not_before && ms(n.not_before) > now) return { key: "scheduled", label: "Scheduled", tone: "blue", hint: "Queued for a later time." };
  return { key: "sending", label: "Sending", tone: "blue", hint: "An attempt is in progress." };
}

// ── KPIs ────────────────────────────────────────────────────────────────────

export type Exceptions = { total: number; failed: number; retrying: number; unknown: number };

export type Kpis = {
  unread: number;
  action: number;
  /** Action notices that arrived in the last 24 hours. */
  actionNew: number;
  critical: number;
  exceptions: Exceptions;
  /** Channels with at least one successful delivery in the window, in a fixed order. */
  channels: string[];
};

function inWindow(n: Notification, now: number): boolean {
  const t = ms(n.created_at);
  return !Number.isNaN(t) && now - t <= HEALTH_WINDOW_DAYS * 86_400_000;
}

export function exceptionsOf(deliveries: Notification[], now: number): Exceptions {
  const out: Exceptions = { total: 0, failed: 0, retrying: 0, unknown: 0 };
  for (const n of deliveries) {
    if (!inWindow(n, now)) continue;
    // A recipient's mute and a quiet-hours hold are not exceptions: nothing went
    // wrong, the person's own preference is doing what they asked (17 Dec 2026).
    if (isRecipientMute(n) || isQuietHold(n)) continue;
    const s = storedStatusOf(n);
    if (s === "FAILED") out.failed++;
    else if (s === "PENDING_UNKNOWN") out.unknown++;
    else if (s === "PENDING" && n.next_attempt_at) out.retrying++;
  }
  out.total = out.failed + out.retrying + out.unknown;
  return out;
}

const CHANNEL_ORDER = ["IN_APP", "EMAIL", "WEBHOOK", "SMS", "PUSH"];

export function kpisOf(messages: Message[], deliveries: Notification[], now: number): Kpis {
  const used = new Set(deliveries.filter((n) => inWindow(n, now) && storedStatusOf(n) === "SENT").map((n) => n.channel));
  return {
    unread: messages.filter((m) => m.unread).length,
    action: messages.filter((m) => m.action).length,
    actionNew: messages.filter((m) => m.action && now - m.createdAt <= 86_400_000).length,
    critical: messages.filter((m) => m.unread && m.priority === "critical").length,
    exceptions: exceptionsOf(deliveries, now),
    channels: CHANNEL_ORDER.filter((c) => used.has(c)).concat([...used].filter((c) => !CHANNEL_ORDER.includes(c)).sort()),
  };
}

// ── channel health ──────────────────────────────────────────────────────────

export type ChannelHealth = {
  channel: string;
  label: string;
  tone: Tone;
  /** "Healthy · 99.9%", "3 retries pending", "No deliveries yet", … */
  text: string;
  /** Successful share of concluded deliveries, 0–100, or null with none concluded. */
  rate: number | null;
  sent: number;
  failed: number;
  retrying: number;
  unknown: number;
};

const HEALTH_CHANNELS: [string, string][] = [
  ["IN_APP", "In-app delivery"],
  ["EMAIL", "Email gateway"],
  ["WEBHOOK", "Webhook delivery"],
];

const pct = (v: number) => `${v >= 99.95 ? "100" : v.toFixed(1)}%`;

/**
 * `known` false means the deliveries could not be read at all: every channel
 * then says so rather than "No deliveries yet", which would be a claim about
 * deliveries nobody could see (17 Dec 2026).
 */
export function channelHealth(deliveries: Notification[], now: number, known: boolean = true): ChannelHealth[] {
  if (!known) {
    const rows: ChannelHealth[] = HEALTH_CHANNELS.map(([channel, label]) => ({ channel, label, tone: "slate", text: "Unknown · not readable", rate: null, sent: 0, failed: 0, retrying: 0, unknown: 0 }));
    rows.push({ channel: "SMS", label: "SMS", tone: "slate", text: "Withdrawn", rate: null, sent: 0, failed: 0, retrying: 0, unknown: 0 });
    return rows;
  }
  const rows: ChannelHealth[] = HEALTH_CHANNELS.map(([channel, label]) => {
    // Mutes and quiet-hours holds say nothing about the channel's health.
    const mine = deliveries.filter((n) => n.channel === channel && inWindow(n, now) && !isRecipientMute(n) && !isQuietHold(n));
    const sent = mine.filter((n) => storedStatusOf(n) === "SENT").length;
    const failed = mine.filter((n) => storedStatusOf(n) === "FAILED").length;
    const retrying = mine.filter((n) => storedStatusOf(n) === "PENDING" && n.next_attempt_at).length;
    const unknown = mine.filter((n) => storedStatusOf(n) === "PENDING_UNKNOWN").length;
    const concluded = sent + failed;
    const rate = concluded ? (sent / concluded) * 100 : null;
    let tone: Tone = "slate";
    let text = "No deliveries yet";
    if (retrying) {
      tone = "amber";
      text = `${retrying} ${retrying === 1 ? "retry" : "retries"} pending`;
    } else if (unknown) {
      tone = "amber";
      text = `${unknown} outcome${unknown === 1 ? "" : "s"} unknown`;
    } else if (rate !== null) {
      if (rate >= 99) {
        tone = "green";
        text = `Healthy · ${pct(rate)}`;
      } else if (rate >= 95) {
        tone = "amber";
        text = `Degraded · ${pct(rate)}`;
      } else {
        tone = "red";
        text = `Failing · ${pct(rate)}`;
      }
    } else if (mine.length) {
      tone = "blue";
      text = "Sending";
    }
    return { channel, label, tone, text, rate, sent, failed, retrying, unknown };
  });
  rows.push({ channel: "SMS", label: "SMS", tone: "slate", text: "Withdrawn", rate: null, sent: 0, failed: 0, retrying: 0, unknown: 0 });
  return rows;
}

// ── the details card ────────────────────────────────────────────────────────

export type Step = { label: string; state: "done" | "current" | "failed" | "na"; note: string };

/** Received → Routed → Delivered → Read. */
export function stepsOf(m: Message, now: number = Date.now()): Step[] {
  const states = m.copies.map((c) => deliveryOf(c, now).key);
  const anyDelivered = states.some((k) => k === "delivered" || k === "accepted" || k === "sent");
  const allFailed = states.every((k) => k === "failed" || k === "cancelled" || k === "expired" || k === "muted");
  const allMuted = states.every((k) => k === "muted");
  const routed = m.copies.some((c) => c.channel === "IN_APP" || (c.delivery_attempts ?? 0) > 0 || !!c.sent_at || !!c.recipient_address);
  const read = readStateOf(m);
  const channels = m.copies.map((c) => channelLabel(c.channel)).join(" + ");
  return [
    { label: "Received", state: "done", note: "Recorded by notification-svc" },
    { label: "Routed", state: routed ? "done" : allFailed ? "failed" : "current", note: routed ? channels : "Waiting for a channel" },
    {
      label: "Delivered",
      state: anyDelivered ? "done" : allFailed ? "failed" : "current",
      note: anyDelivered ? "At least one channel delivered" : allMuted ? "Muted by the recipient's preferences" : allFailed ? "No channel delivered it" : "Not yet",
    },
    {
      label: "Read",
      state: read === "read" ? "done" : read === "unread" ? "current" : "na",
      note: READ_TEXT[read],
    },
  ];
}

export type Guidance = { title: string; text: string; tone: "blue" | "amber" | "red" };

/** What the reader should do, in one plain sentence. */
export function guidanceOf(m: Message, now: number = Date.now()): Guidance {
  const states = m.copies.map((c) => deliveryOf(c, now).key);
  if (states.every((k) => k === "muted")) {
    return {
      title: "Muted by your preferences",
      text: "This routine notice was not delivered because you muted its channel. Change that under Preferences; security and transactional notices always arrive.",
      tone: "blue",
    };
  }
  if (states.every((k) => k === "failed")) {
    return { title: "This notice was not delivered", text: m.primary.failure_reason || "Every channel failed. The delivery register shows why.", tone: "red" };
  }
  switch (m.kind) {
    case "decision":
      return {
        title: "Your decision is needed",
        text: "Open the request to approve or reject it. Marking this notice as read does not decide anything.",
        tone: "amber",
      };
    case "changes":
      return { title: "Changes were requested", text: "Open your request, make the changes it asks for and send it again.", tone: "amber" };
    case "security":
      return {
        title: "Check this was you",
        text: "If you did not expect it, tell your security team. Marking it as read changes no security setting.",
        tone: "red",
      };
    default:
      return { title: "For your information", text: "No action is needed. Mark it as read to clear it from your unread count.", tone: "blue" };
  }
}

/** Where the notice's subject lives in this console, when it can be named. */
export function linkOf(m: Message): { href: string; label: string } | null {
  const ref = m.primary.source_reference ?? "";
  if (!UUID.test(ref)) return null;
  const head = eventHead(m.primary);
  if (head === "workflow") return { href: `/admin/workflows/${ref}?from=notifications`, label: m.kind === "decision" ? "Open request to decide" : "Open request" };
  if (head === "obligation" || head === "obligations") return { href: `/admin/obligations/${ref}`, label: "Open obligation" };
  return null;
}

export type TimelineEvent = { at: string; what: string; detail?: string; tone: Tone };

/** Delivery attempts by copy id, when the reader may see them (see listAttempts). */
export type AttemptsByCopy = Record<string, DeliveryAttempt[]>;

const ATTEMPT_WORD: Record<string, string> = { request: "first try", retry: "retry", resend: "resend", sweep: "recovery sweep" };

/**
 * The record's own history, oldest first, from every copy.
 *
 * With `attempts` (17 Dec 2026), every failed or rescheduled attempt is listed
 * from the attempts ledger. Without it only the row's LAST attempt is known, so
 * once a retry succeeds the failures before it would vanish from the "Audit
 * history" pane: a notice that failed twice and then went out would read as if
 * it went out first time.
 */
export function timelineOf(m: Message, attempts: AttemptsByCopy = {}): TimelineEvent[] {
  const out: TimelineEvent[] = [];
  for (const c of m.copies) {
    const ch = channelLabel(c.channel);
    out.push({ at: c.created_at, what: `${ch} copy recorded`, detail: c.created_by_principal_id ? `by ${c.created_by_principal_id}` : undefined, tone: "blue" });
    const ledger = attempts[c.notification_id];
    if (ledger?.length) {
      // The successful attempt (ACCEPTED) is the "sent" line below; list the others.
      for (const a of ledger) {
        if (a.outcome === "ACCEPTED") continue;
        out.push({
          at: a.attempted_at,
          what: `${ch} attempt ${a.attempt_number}${a.origin && ATTEMPT_WORD[a.origin] ? ` (${ATTEMPT_WORD[a.origin]})` : ""}: ${a.outcome.toLowerCase().replace(/_/g, " ")}`,
          detail: a.failure_reason,
          tone: a.outcome === "FAILED" ? "red" : "amber",
        });
      }
    } else if (c.last_attempt_at && c.last_attempt_at !== c.sent_at)
      out.push({
        at: c.last_attempt_at,
        what: `${ch} attempt ${c.delivery_attempts ?? ""}`.trim(),
        detail: c.failure_reason,
        tone: c.failure_reason ? "amber" : "slate",
      });
    if (c.sent_at) {
      const s = storedStatusOf(c);
      out.push({
        at: c.sent_at,
        what: s === "FAILED" ? `${ch} failed` : c.channel === "IN_APP" ? "Delivered in-app" : c.channel === "EMAIL" ? "Email accepted by provider" : `${ch} sent`,
        // Not the provider's raw answer (internal host, message-id): that is
        // operator evidence, kept in the receipt and the register (18 Dec 2026).
        detail: s === "FAILED" ? c.failure_reason : undefined,
        tone: s === "FAILED" ? "red" : "green",
      });
    }
    if (c.unknown_at) out.push({ at: c.unknown_at, what: `${ch} outcome unknown`, tone: "amber" });
    if (c.resolved_at) out.push({ at: c.resolved_at, what: `${ch} outcome settled`, detail: c.resolution_note, tone: "slate" });
    if (c.last_resent_at)
      out.push({ at: c.last_resent_at, what: `${ch} resent${c.resend_count && c.resend_count > 1 ? ` (${c.resend_count} times)` : ""}`, detail: c.last_resend_reason, tone: "slate" });
    if (c.cancelled_at) out.push({ at: c.cancelled_at, what: `${ch} cancelled`, detail: c.cancel_reason, tone: "slate" });
    if (c.read_at) out.push({ at: c.read_at, what: "Opened by the recipient", tone: "green" });
  }
  return out.filter((e) => !Number.isNaN(ms(e.at))).sort((a, b) => ms(a.at) - ms(b.at));
}

// ── time ────────────────────────────────────────────────────────────────────

export function timeAgo(t: number, now: number): string {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "just now";
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} hr${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  if (d < 14) return `${d} day${d === 1 ? "" : "s"} ago`;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(t));
}

export function utcTime(v: string | number | undefined): string {
  if (v === undefined || v === "") return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return `${new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(d)} UTC`;
}

// ── exports ─────────────────────────────────────────────────────────────────

const csvCell = (v: string | number | undefined) => {
  const s = v === undefined ? "" : String(v);
  // A leading = + - @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** The whole inbox as CSV, one line per message. */
export function inboxCsv(messages: Message[], names: { entity: (id: string) => string }, now: number): string {
  const head = ["Reference", "Notification ID", "Received (UTC)", "Subject", "Priority", "Category", "Entity", "Read", "Channels", "Delivery", "Source event", "Linked record", "Correlation ID"];
  const lines = [head.join(",")];
  for (const m of messages) {
    lines.push(
      [
        m.ref,
        m.id,
        new Date(m.createdAt).toISOString(),
        m.subject,
        PRIORITY_LABEL[m.priority],
        CATEGORY_LABEL[m.category],
        names.entity(m.entityId),
        m.readAt ? new Date(m.readAt).toISOString() : m.unread ? "unread" : "not tracked",
        m.copies.map((c) => channelLabel(c.channel)).join(" + "),
        m.copies.map((c) => deliveryOf(c, now).label).join(" + "),
        m.primary.source_event_type,
        m.primary.source_reference,
        m.primary.correlation_id,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}

// ── audit receipt ───────────────────────────────────────────────────────────

/** A plain-text receipt of one notice: what it said, where it went, what happened. */
export function receiptOf(m: Message, names: { entity: (id: string) => string }, now: number, attempts: AttemptsByCopy = {}): string {
  const lines: string[] = [];
  lines.push(`# Notification audit receipt — ${m.ref}`);
  lines.push("");
  lines.push(`Generated: ${utcTime(now)}`);
  lines.push(`Notification ID: ${m.id}`);
  lines.push(`Subject: ${m.subject}`);
  lines.push(`Entity: ${names.entity(m.entityId)} (${m.entityId})`);
  lines.push(`Category: ${CATEGORY_LABEL[m.category]} · Priority: ${PRIORITY_LABEL[m.priority]} (set by notice type)`);
  lines.push(`Source event: ${m.primary.source_event_type || "—"}`);
  lines.push(`Source reference: ${m.primary.source_reference || "—"}`);
  lines.push(`Correlation ID: ${m.primary.correlation_id || "—"}`);
  lines.push(`Recipient: ${m.primary.recipient_principal_id}`);
  lines.push(`Received: ${utcTime(m.createdAt)}`);
  const read = readStateOf(m);
  lines.push(`Read: ${m.readAt ? utcTime(m.readAt) : read === "unread" ? "not yet" : read === "not_delivered" ? "not delivered in-app" : "not tracked for email"}`);
  lines.push("");
  lines.push("## Channels");
  for (const c of m.copies) {
    const d = deliveryOf(c, now);
    lines.push("");
    lines.push(`- ${channelLabel(c.channel)} — ${d.label} (${c.status})`);
    lines.push(`  - Copy ID: ${c.notification_id}`);
    lines.push(`  - Delivered to: ${c.recipient_address || (c.channel === "IN_APP" ? "the recipient's in-app inbox" : "—")}`);
    if (c.recipient_address_source)
      lines.push(`  - Address from: ${c.recipient_address_source === "IDENTITY_CONTEXT" ? "identity record" : "the sending request"}`);
    lines.push(`  - Attempts: ${c.delivery_attempts ?? 0}`);
    // In-app is delivered by being recorded, so its note is the delivery; only an
    // outside provider's acceptance falls short of receipt (17 Dec 2026).
    if (c.provider_response)
      lines.push(
        c.channel === "IN_APP"
          ? `  - Delivery note: ${c.provider_response} (recorded in the inbox; not proof it was read)`
          : `  - Provider evidence: ${c.provider_response} (acceptance only, not proof of receipt)`,
      );
    if (c.failure_reason) lines.push(`  - Last failure: ${c.failure_reason}`);
  }
  lines.push("");
  lines.push("## History");
  for (const e of timelineOf(m, attempts)) lines.push(`- ${utcTime(e.at)} — ${e.what}${e.detail ? ` — ${e.detail}` : ""}`);
  lines.push("");
  lines.push("## Message");
  lines.push("");
  lines.push(m.body || "(no body)");
  lines.push("");
  return lines.join("\n");
}
