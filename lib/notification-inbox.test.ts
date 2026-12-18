import { describe, expect, it } from "vitest";
import type { Notification } from "@/lib/api/notifications";
import {
  categoryOf,
  channelHealth,
  deliveryOf,
  groupMessages,
  guidanceOf,
  inboxCsv,
  kpisOf,
  linkOf,
  plainText,
  priorityOf,
  receiptOf,
  rowsFor,
  shortRef,
  stepsOf,
  tabCounts,
  timeAgo,
  timelineOf,
  exceptionsOf,
  isUnreadCopy,
  readStateOf,
  searchItems,
  toListItem,
} from "./notification-inbox";
import { storedStatusOf } from "./notification-status";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const WF = "11111111-2222-3333-4444-555555555555";
const ENTITY = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

let seq = 0;
function n(over: Partial<Notification> = {}): Notification {
  seq += 1;
  const id = `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`;
  return {
    notification_id: id,
    tenant_id: "t",
    legal_entity_id: ENTITY,
    recipient_principal_id: "me",
    channel: "IN_APP",
    subject: `Subject ${seq}`,
    body: "Body",
    status: "SENT",
    correlation_id: `c-${seq}`,
    created_by_principal_id: "svc-workflow",
    created_at: "2026-12-02T11:00:00Z",
    sent_at: "2026-12-02T11:00:00Z",
    ...over,
  } as Notification;
}

const names = { entity: (id: string) => (id === ENTITY ? "Zoiko UK" : id) };

describe("categories and priority", () => {
  it("reads the category from the event type, and S0 is always security", () => {
    expect(categoryOf({ source_event_type: "workflow.approval_requested" })).toBe("governance");
    expect(categoryOf({ source_event_type: "identity.password_reset_requested" })).toBe("security");
    expect(categoryOf({ source_event_type: "payroll.run_finalized" })).toBe("finance");
    expect(categoryOf({ source_event_type: "appt.reminder" })).toBe("operations");
    expect(categoryOf({ source_event_type: undefined })).toBe("operations");
    expect(categoryOf({ source_event_type: "appt.reminder", communication_class: "S0" })).toBe("security");
  });

  it("security and escalations are critical, decisions and changes high, the rest normal", () => {
    expect(priorityOf({ source_event_type: "identity.password_reset_requested" })).toBe("critical");
    expect(priorityOf({ source_event_type: "workflow.escalated" })).toBe("critical");
    expect(priorityOf({ source_event_type: "workflow.approval_requested" })).toBe("high");
    expect(priorityOf({ source_event_type: "workflow.changes_requested" })).toBe("high");
    expect(priorityOf({ source_event_type: "workflow.approved" })).toBe("normal");
  });
});

describe("groupMessages", () => {
  it("joins the in-app and email copies of one notice, in-app first", () => {
    const email = n({ channel: "EMAIL", subject: "Approval needed: X", source_event_type: "workflow.approval_requested", source_reference: WF, body: "<p>Hello &amp; welcome</p>", created_at: "2026-12-02T11:00:01Z" });
    const inApp = n({ channel: "IN_APP", subject: "Approval needed: X", source_event_type: "workflow.approval_requested", source_reference: WF, body: "Hello & welcome" });
    const other = n({ subject: "Something else" });
    const ms = groupMessages([email, inApp, other]);
    expect(ms).toHaveLength(2);
    const m = ms.find((x) => x.subject === "Approval needed: X")!;
    expect(m.copies.map((c) => c.channel)).toEqual(["IN_APP", "EMAIL"]);
    expect(m.id).toBe(inApp.notification_id);
    expect(m.unread).toBe(true);
    expect(m.action).toBe(true);
  });

  it("keeps two sends of the same subject apart when far apart in time", () => {
    const a = n({ subject: "Daily digest", created_at: "2026-12-01T08:00:00Z" });
    const b = n({ subject: "Daily digest", created_at: "2026-12-02T08:00:00Z" });
    expect(groupMessages([a, b])).toHaveLength(2);
  });

  it("an email-only notice is never unread, and its HTML becomes text", () => {
    const [m] = groupMessages([n({ channel: "EMAIL", body: "<p>Line one<br>Line two</p><p>Para &lt;b&gt;</p>" })]);
    expect(m.unread).toBe(false);
    expect(m.body).toBe("Line one\nLine two\n\nPara <b>");
  });

  it("a read in-app copy is not an action any more", () => {
    const [m] = groupMessages([n({ source_event_type: "workflow.approval_requested", read_at: "2026-12-02T11:30:00Z" })]);
    expect(m.unread).toBe(false);
    expect(m.action).toBe(false);
    expect(m.readAt).toBe("2026-12-02T11:30:00Z");
  });
});

describe("tabs, filters and KPIs", () => {
  const ms = groupMessages([
    n({ source_event_type: "workflow.approval_requested", subject: "Approve payroll", created_at: "2026-12-02T10:00:00Z" }),
    n({ source_event_type: "workflow.approval_requested", subject: "Old approval", created_at: "2026-11-20T10:00:00Z" }),
    n({ source_event_type: "identity.password_reset_requested", subject: "Reset", created_at: "2026-12-02T09:00:00Z" }),
    n({ source_event_type: "payroll.paid", subject: "Paid", read_at: "2026-12-02T09:30:00Z", created_at: "2026-12-02T08:00:00Z" }),
    n({ source_event_type: "appt.reminder", subject: "Reminder", legal_entity_id: "other", created_at: "2026-12-02T07:00:00Z" }),
  ]);

  it("counts each tab", () => {
    expect(tabCounts(ms)).toEqual({ all: 5, action: 2, security: 1, governance: 2, operations: 1, finance: 1 });
  });

  it("filters by search, priority, entity and unread", () => {
    expect(rowsFor(ms, { q: "approve" }, "all", names.entity).map((m) => m.subject)).toEqual(["Approve payroll"]);
    expect(rowsFor(ms, { q: "payroll" }, "all", names.entity).map((m) => m.subject)).toEqual(["Approve payroll", "Paid"]);
    expect(rowsFor(ms, { q: "zoiko uk" }, "all", names.entity)).toHaveLength(4);
    expect(rowsFor(ms, { priority: "critical" }, "all").map((m) => m.subject)).toEqual(["Reset"]);
    expect(rowsFor(ms, { entity: "other" }, "all").map((m) => m.subject)).toEqual(["Reminder"]);
    expect(rowsFor(ms, { unread: "1" }, "all")).toHaveLength(4);
    expect(rowsFor(ms, {}, "action")).toHaveLength(2);
  });

  it("the browser's instant search finds exactly what the server's search finds", () => {
    const items = rowsFor(ms, {}, "all", names.entity).map((m) => toListItem(m, names.entity));
    for (const q of ["approve", "payroll", "zoiko uk", "  RESET ", "governance", "c-2", "nothing-here", ""]) {
      const server = rowsFor(ms, { q }, "all", names.entity).map((m) => m.id);
      expect(searchItems(items, q).map((i) => i.id), q).toEqual(server);
    }
  });

  it("a list item carries the unread copy ids and a short body, not every copy", () => {
    const [m] = groupMessages([n({ source_event_type: "workflow.approval_requested", body: "x".repeat(2000) })]);
    const item = toListItem(m, names.entity);
    expect(item.unreadIds).toEqual([m.id]);
    expect(item.body.length).toBeLessThanOrEqual(400);
    expect(item).not.toHaveProperty("copies");
    expect(item).not.toHaveProperty("primary");
    expect(searchItems([item], "x".repeat(1500))).toHaveLength(1);
  });

  it("KPIs equal the rows their links open", () => {
    const k = kpisOf(ms, [], NOW);
    expect(k.unread).toBe(rowsFor(ms, { unread: "1" }, "all").length);
    expect(k.action).toBe(rowsFor(ms, {}, "action").length);
    expect(k.critical).toBe(rowsFor(ms, { priority: "critical", unread: "1" }, "all").length);
    expect(k.actionNew).toBe(1);
  });

  it("delivery exceptions and channels count the last 30 days only", () => {
    const deliveries = [
      n({ status: "FAILED", channel: "EMAIL" }),
      n({ status: "PENDING", channel: "WEBHOOK", next_attempt_at: "2026-12-02T12:05:00Z" }),
      n({ status: "PENDING_UNKNOWN" as Notification["status"], channel: "EMAIL" }),
      n({ status: "FAILED", channel: "EMAIL", created_at: "2026-10-01T00:00:00Z" }),
      n({ status: "SENT", channel: "IN_APP" }),
      n({ status: "SENT", channel: "EMAIL" }),
    ];
    const k = kpisOf([], deliveries, NOW);
    expect(k.exceptions).toEqual({ total: 3, failed: 1, retrying: 1, unknown: 1 });
    expect(k.channels).toEqual(["IN_APP", "EMAIL"]);
  });
});

describe("delivery and health", () => {
  it("never calls an accepted email delivered", () => {
    expect(deliveryOf(n({ channel: "EMAIL" })).label).toBe("Email accepted");
    expect(deliveryOf(n({ channel: "IN_APP" })).label).toBe("In-app delivered");
    expect(deliveryOf(n({ status: "PENDING", next_attempt_at: "2026-12-02T12:05:00Z" })).key).toBe("retrying");
    expect(deliveryOf(n({ status: "FAILED", failure_reason: "no address" })).hint).toBe("no address");
    expect(deliveryOf(n({ status: "PENDING", not_before: "2026-12-03T00:00:00Z" }), NOW).key).toBe("scheduled");
  });

  it("rates each channel and flags retries", () => {
    const rows = channelHealth(
      [
        ...Array.from({ length: 99 }, () => n({ channel: "IN_APP" })),
        n({ channel: "IN_APP", status: "FAILED" }),
        n({ channel: "EMAIL", status: "FAILED" }),
        n({ channel: "EMAIL" }),
        n({ channel: "WEBHOOK", status: "PENDING", next_attempt_at: "2026-12-02T12:05:00Z" }),
      ],
      NOW,
    );
    const by = Object.fromEntries(rows.map((r) => [r.channel, r]));
    expect(by.IN_APP.text).toBe("Healthy · 99.0%");
    expect(by.IN_APP.tone).toBe("green");
    expect(by.EMAIL.text).toBe("Failing · 50.0%");
    expect(by.WEBHOOK.text).toBe("1 retry pending");
    expect(by.SMS.text).toBe("Withdrawn");
  });

  it("reads the service's precise §3.3 states the same as the stored ones", () => {
    const precise = (status: string, over: Partial<Notification> = {}) => n({ status: status as Notification["status"], ...over });
    expect(storedStatusOf({ status: "DELIVERED_TO_INBOX" })).toBe("SENT");
    expect(storedStatusOf({ status: "PROVIDER_ACCEPTED" })).toBe("SENT");
    expect(storedStatusOf({ status: "RETRY_SCHEDULED" })).toBe("PENDING");
    expect(storedStatusOf({ status: "DELIVERY_UNKNOWN" })).toBe("PENDING_UNKNOWN");
    expect(storedStatusOf({ status: "PROVIDER_ACCEPTED", stored_status: "SENT" })).toBe("SENT");
    expect(deliveryOf(precise("DELIVERED_TO_INBOX")).label).toBe("In-app delivered");
    expect(deliveryOf(precise("PROVIDER_ACCEPTED", { channel: "EMAIL" })).label).toBe("Email accepted");
    expect(deliveryOf(precise("RETRY_SCHEDULED", { next_attempt_at: "2026-12-02T12:05:00Z" })).key).toBe("retrying");
    expect(deliveryOf(precise("DELIVERY_UNKNOWN")).key).toBe("unknown");
    const rows = channelHealth([precise("DELIVERED_TO_INBOX"), precise("PROVIDER_ACCEPTED", { channel: "EMAIL" }), precise("FAILED", { channel: "EMAIL" })], NOW);
    expect(rows.find((r) => r.channel === "IN_APP")!.text).toBe("Healthy · 100%");
    expect(rows.find((r) => r.channel === "EMAIL")!.text).toBe("Failing · 50.0%");
    expect(kpisOf([], [precise("RETRY_SCHEDULED", { next_attempt_at: "2026-12-02T12:05:00Z" }), precise("DELIVERY_UNKNOWN")], NOW).exceptions).toEqual({ total: 2, failed: 0, retrying: 1, unknown: 1 });
  });

  it("says plainly when a channel has no deliveries", () => {
    expect(channelHealth([], NOW).find((r) => r.channel === "EMAIL")!.text).toBe("No deliveries yet");
  });
});

describe("the details card", () => {
  it("steps: email-only has no read step; a failed notice fails delivery", () => {
    const [emailOnly] = groupMessages([n({ channel: "EMAIL", delivery_attempts: 1 })]);
    expect(stepsOf(emailOnly, NOW).map((s) => s.state)).toEqual(["done", "done", "done", "na"]);
    const [failed] = groupMessages([n({ channel: "EMAIL", status: "FAILED", delivery_attempts: 1, failure_reason: "bounced" })]);
    expect(stepsOf(failed, NOW)[2].state).toBe("failed");
    expect(guidanceOf(failed, NOW).title).toBe("This notice was not delivered");
    const [read] = groupMessages([n({ read_at: "2026-12-02T11:10:00Z" })]);
    expect(stepsOf(read, NOW)[3].state).toBe("done");
  });

  it("links a workflow notice to its request, and nothing else without a record id", () => {
    const [wf] = groupMessages([n({ source_event_type: "workflow.approval_requested", source_reference: WF })]);
    expect(linkOf(wf)).toEqual({ href: `/admin/workflows/${WF}?from=notifications`, label: "Open request to decide" });
    expect(guidanceOf(wf, NOW).title).toBe("Your decision is needed");
    const [plain] = groupMessages([n({ source_event_type: "appt.reminder", source_reference: "not-a-uuid" })]);
    expect(linkOf(plain)).toBeNull();
  });

  it("builds the history from every copy, oldest first", () => {
    const [m] = groupMessages([
      n({ channel: "IN_APP", subject: "S", read_at: "2026-12-02T11:20:00Z" }),
      n({ channel: "EMAIL", subject: "S", sent_at: "2026-12-02T11:00:05Z", provider_response: "queued as ABC" }),
    ]);
    const t = timelineOf(m).map((e) => e.what);
    expect(t[t.length - 1]).toBe("Opened by the recipient");
    expect(t).toContain("Email accepted by provider");
    // The provider's raw answer (internal host, message-id) is operator evidence,
    // not something the reader's history shows (18 Dec 2026). The receipt keeps it.
    expect(timelineOf(m).some((e) => e.detail?.includes("queued as ABC"))).toBe(false);
    expect(receiptOf(m, names, NOW)).toContain("queued as ABC");
  });
});

describe("exports and helpers", () => {
  it("receipt names every channel and does not overstate email", () => {
    const [m] = groupMessages([n({ channel: "EMAIL", subject: "S", provider_response: "id-1", recipient_address: "a@b.c", recipient_address_source: "IDENTITY_CONTEXT" })]);
    const r = receiptOf(m, names, NOW);
    expect(r).toContain(`# Notification audit receipt — ${m.ref}`);
    expect(r).toContain("Email — Email accepted (SENT)");
    expect(r).toContain("acceptance only, not proof of receipt");
    expect(r).toContain("Read: not tracked for email");
  });

  it("CSV quotes commas and defuses formulas", () => {
    const [m] = groupMessages([n({ subject: "=SUM(A1), now" })]);
    const csv = inboxCsv([m], names, NOW);
    expect(csv.split("\r\n")[1]).toContain(`"'=SUM(A1), now"`);
  });

  it("short refs, relative time and plain text", () => {
    expect(shortRef("0193a5c2-0000-7000-8000-00008c29e4ab")).toBe("NT-8C29E4AB");
    expect(shortRef("0193a5c2-0000-7000-8000-000000000001")).not.toBe(shortRef("0193a5c2-0000-7000-8000-000000000002"));
    expect(timeAgo(NOW - 3 * 60_000, NOW)).toBe("3 min ago");
    expect(timeAgo(NOW - 2 * 3_600_000, NOW)).toBe("2 hrs ago");
    expect(timeAgo(NOW - 30_000, NOW)).toBe("just now");
    expect(plainText("no tags here")).toBe("no tags here");
  });
});

// 17 Dec 2026 walk: a recipient's mute and a quiet-hours hold are preferences
// working, not delivery faults; an in-app copy the mute refused is not unread;
// the audit history keeps failed attempts after a retry succeeds.
describe("preferences at work, and attempts", () => {
  const MUTED = "NCD-010 CHANNEL_SUPPRESSED: the recipient muted IN_APP for routine messages";
  const QUIET = "NCD-012 QUIET_HOUR_DEFERRED: routine message held until 2026-12-02T20:00:00Z (recipient quiet hours 08:00 to 20:00, UTC)";

  it("a muted in-app copy is not unread, has nothing to mark, and reads as not delivered", () => {
    const c = n({ status: "FAILED", communication_class: "A1", failure_reason: MUTED, sent_at: undefined });
    expect(isUnreadCopy(c)).toBe(false);
    const [m] = groupMessages([c]);
    expect(m.unread).toBe(false);
    expect(readStateOf(m)).toBe("not_delivered");
    expect(deliveryOf(c, NOW)).toMatchObject({ key: "muted", tone: "slate" });
    expect(guidanceOf(m, NOW).title).toMatch(/muted/i);
    expect(stepsOf(m, NOW)[3]).toMatchObject({ state: "na", note: "Not delivered in-app" });
  });

  it("a quiet-hours hold is not a retry and not an exception; a policy suppression still is", () => {
    const held = n({ channel: "EMAIL", status: "RETRY_SCHEDULED", stored_status: "PENDING", failure_reason: QUIET, next_attempt_at: "2026-12-02T20:00:00Z", sent_at: undefined });
    const muted = n({ channel: "EMAIL", status: "FAILED", failure_reason: "NCD-010 CHANNEL_SUPPRESSED: the recipient muted EMAIL for routine messages", sent_at: undefined });
    const bounced = n({ channel: "EMAIL", status: "FAILED", failure_reason: "NCD-010 CHANNEL_SUPPRESSED: refused by delivery policy (HARD_BOUNCE): bounced", sent_at: undefined });
    expect(deliveryOf(held, NOW)).toMatchObject({ key: "held", tone: "blue" });
    expect(exceptionsOf([held, muted, bounced], NOW)).toEqual({ total: 1, failed: 1, retrying: 0, unknown: 0 });
    const email = channelHealth([held, muted], NOW).find((r) => r.channel === "EMAIL")!;
    expect(email).toMatchObject({ text: "No deliveries yet", failed: 0, retrying: 0 });
  });

  it("health says unknown, not empty, when the deliveries could not be read", () => {
    const rows = channelHealth([], NOW, false);
    expect(rows.filter((r) => r.channel !== "SMS").every((r) => r.text === "Unknown · not readable")).toBe(true);
  });

  it("the audit history lists failed attempts from the attempts ledger after a retry succeeds", () => {
    const e = n({ channel: "EMAIL", status: "PROVIDER_ACCEPTED", stored_status: "SENT", delivery_attempts: 3, last_attempt_at: "2026-12-02T11:05:00Z", sent_at: "2026-12-02T11:05:00Z", provider_response: "smtp accepted" });
    const [m] = groupMessages([e]);
    const plain = timelineOf(m).map((t) => t.what);
    expect(plain.some((w) => /attempt/.test(w))).toBe(false);
    const attempts = {
      [e.notification_id]: [
        { attempt_id: "a1", notification_id: e.notification_id, attempt_number: 1, origin: "request", channel: "EMAIL", outcome: "RETRYING", failure_reason: "smtp: dial tcp: no such host", attempted_at: "2026-12-02T11:00:01Z" },
        { attempt_id: "a2", notification_id: e.notification_id, attempt_number: 2, origin: "retry", channel: "EMAIL", outcome: "RETRYING", failure_reason: "smtp: dial tcp: no such host", attempted_at: "2026-12-02T11:01:00Z" },
        { attempt_id: "a3", notification_id: e.notification_id, attempt_number: 3, origin: "retry", channel: "EMAIL", outcome: "ACCEPTED", attempted_at: "2026-12-02T11:05:00Z" },
      ],
    };
    const full = timelineOf(m, attempts).map((t) => t.what);
    expect(full).toEqual(["Email copy recorded", "Email attempt 1 (first try): retrying", "Email attempt 2 (retry): retrying", "Email accepted by provider"]);
    expect(receiptOf(m, names, NOW, attempts)).toContain("Email attempt 2 (retry): retrying");
  });

  it("the receipt does not call an in-app delivery a mere acceptance", () => {
    const [m] = groupMessages([n({ provider_response: "in-app; readable from the recipient's notification register" })]);
    const r = receiptOf(m, names, NOW);
    expect(r).toContain("Delivery note: in-app;");
    expect(r).not.toContain("acceptance only");
  });
});
