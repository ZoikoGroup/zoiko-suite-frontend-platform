import Link from "next/link";
import { Badge } from "@/components/ui";
import { CopyableId } from "@/components/admin/shared";
import { CELL, HEAD } from "@/components/admin/shared/form";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/format";
import {
  readNotification,
  type Notification,
} from "@/lib/api/notifications";

const TONE = {
  sent: "success",
  pending: "neutral",
  // Warning, not danger. A scheduled retry has not been given up on — the
  // platform is still actively trying to deliver it — so it must not sit in
  // the register wearing the same colour as a notice that definitively did not
  // go out.
  retrying: "warning",
  // Neither is a fault (17 Dec 2026): a routine notice held for the recipient's
  // quiet hours, and one the recipient's own mute stopped.
  held: "neutral",
  muted: "neutral",
  failed: "danger",
} as const;

const LABEL: Partial<Record<keyof typeof TONE, string>> = {
  retrying: "RETRYING",
  held: "HELD · QUIET HOURS",
  muted: "MUTED BY RECIPIENT",
};

/**
 * Raw delivery records.
 *
 * A FAILED row is not a cosmetic error state — it is recorded proof the notice
 * did not go out. It is now genuinely reachable: a provider refusing the
 * recipient, an address that could not be resolved, or a channel with no
 * provider behind it all produce one.
 *
 * SENT must not be rendered as "received". For IN_APP it does mean delivered —
 * the row is the delivery. For EMAIL it means a provider accepted the message,
 * which ZS-SVC-Y-001 §0.4 requires be reported as acceptance and nothing more.
 */
/**
 * The column headings stay at the top of the scroll box. Sticky on each cell,
 * not on <thead>, with the divider drawn as an inset shadow: a collapsed table
 * border scrolls away with the first row.
 */
const STICKY_HEAD = cn(
  HEAD,
  "sticky top-0 z-10 bg-slate-50 shadow-[inset_0_-1px_0_0_#e2e8f0] dark:bg-slate-900 dark:shadow-[inset_0_-1px_0_0_#1e293b]",
);

export function NotificationTable({
  notifications,
  openHref,
  selectedId,
}: {
  notifications: Notification[];
  /** Where a row's subject leads (the operations console's details card). */
  openHref?: (id: string) => string;
  selectedId?: string;
}) {
  const count = notifications.length;
  return (
    <>
      <p className="mb-2 text-[12px] text-slate-500 dark:text-slate-400" data-testid="nt-register-count">
        {count} {count === 1 ? "delivery" : "deliveries"}, newest first. Scroll inside the box; the column headings stay in place.
      </p>
      {/* A fixed-height box that scrolls on its own (18 Dec 2026): the whole
          register used to sit in the page, so 375 rows made it ~31,000 px tall.
          Focusable so the box can be scrolled from the keyboard. */}
      <div
        role="region"
        aria-label="Delivery register rows"
        tabIndex={0}
        className="max-h-[min(70vh,640px)] overflow-auto overscroll-contain rounded-lg border border-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 dark:border-slate-800"
        data-testid="nt-register-scroll"
      >
        <table className="w-full min-w-[56rem] border-collapse text-left">
          <thead>
            <tr>
              <th scope="col" className={STICKY_HEAD}>
                Subject
              </th>
              <th scope="col" className={STICKY_HEAD}>
                Channel
              </th>
              <th scope="col" className={STICKY_HEAD}>
                Status
              </th>
              <th scope="col" className={STICKY_HEAD}>
                Recipient
              </th>
              <th scope="col" className={STICKY_HEAD}>
                Source
              </th>
              <th scope="col" className={STICKY_HEAD}>
                Recorded
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.map((notification) => {
              const reading = readNotification(notification);
  
              return (
                <tr
                  key={notification.notification_id}
                  className={cn(
                    "align-top transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800/60",
                    selectedId === notification.notification_id && "bg-blue-50/70 dark:bg-blue-500/10",
                  )}
                  data-testid="nt-register-row"
                >
                  <td className={cn(CELL, "max-w-[16rem] font-medium text-slate-900 dark:text-slate-100")}>
                    {openHref ? (
                      <Link href={openHref(notification.notification_id)} scroll={false} className="break-words text-navy-800 hover:underline dark:text-navy-200">
                        {notification.subject}
                      </Link>
                    ) : (
                      <span className="break-words">{notification.subject}</span>
                    )}
                    <p className="mt-0.5">
                      <CopyableId value={notification.notification_id} className="font-normal" />
                    </p>
                  </td>
                  <td className={CELL}>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-navy-700 dark:bg-slate-800 dark:text-navy-300">
                      {notification.channel}
                    </span>
                  </td>
                  <td className={CELL}>
                    <Badge tone={TONE[reading]} dot>
                      {/* RETRYING is a reading, not a stored status — the row
                          really is PENDING. Showing the raw status here would
                          put a plain "PENDING" next to an amber badge and a
                          failure reason, which reads as a contradiction. */}
                      {LABEL[reading] ?? notification.status}
                    </Badge>
                    {reading === "failed" && (
                      <p className="mt-1 max-w-[14rem] text-[11px] leading-snug text-amber-600 dark:text-amber-400">
                        {notification.failure_reason ?? "delivery failed"}
                      </p>
                    )}
                    {(reading === "held" || reading === "muted") && (
                      <p className="mt-1 max-w-[14rem] text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                        {reading === "held"
                          ? `Routine notice waiting for the recipient's quiet hours to end${
                              notification.next_attempt_at ? ` (${formatDateTime(notification.next_attempt_at)})` : ""
                            }. Nothing failed.`
                          : "The recipient muted this channel for routine notices, so it was not sent. Not a delivery failure."}
                      </p>
                    )}
                    {reading === "retrying" && (
                      <p className="mt-1 max-w-[14rem] text-[11px] leading-snug text-amber-600 dark:text-amber-400">
                        {/* Deliberately phrased as the LAST attempt, not as the
                            outcome. The notice has not failed; this is why the
                            most recent try did not land. */}
                        Attempt {notification.delivery_attempts ?? 1} failed
                        {notification.failure_reason ? `: ${notification.failure_reason}` : ""}
                        {notification.next_attempt_at && (
                          <span className="mt-0.5 block text-slate-500 dark:text-slate-400">
                            Next attempt {formatDateTime(notification.next_attempt_at)}
                          </span>
                        )}
                      </p>
                    )}
  
                    {/* Read state, IN_APP only. This service cannot observe
                        whether an email was opened and does not pretend to, so
                        the absence of a marker on an EMAIL row is not "unread" —
                        it is "unknowable", and showing "unread" there would be a
                        claim the platform has no basis for. */}
                    {notification.channel === "IN_APP" && reading === "sent" && (
                      <p className="mt-1 text-[11px] leading-snug">
                        {notification.read_at ? (
                          <span className="text-slate-500 dark:text-slate-400">
                            Read {formatDateTime(notification.read_at)}
                          </span>
                        ) : (
                          <span className="font-medium text-navy-600 dark:text-navy-300">
                            Unread
                          </span>
                        )}
                      </p>
                    )}
  
                    {/* Acceptance evidence, never a delivery receipt. */}
                    {notification.provider_response && reading === "sent" && (
                      <p
                        className="mt-1 max-w-[14rem] truncate text-[11px] leading-snug text-slate-400 dark:text-slate-500"
                        title={`Provider acceptance evidence — not proof of receipt: ${notification.provider_response}`}
                      >
                        {notification.provider_response}
                      </p>
                    )}
                  </td>
                  <td className={cn(CELL, "text-slate-500 dark:text-slate-400")}>
                    <CopyableId value={notification.recipient_principal_id} />
  
                    {/* Where the message actually went, and who vouched for that
                        address. The register named only the principal before, so
                        "which address did we use" — the whole question when
                        someone says they never received a notice — had no answer
                        anywhere in the console. */}
                    {notification.recipient_address ? (
                      <span className="mt-1 block text-[11px] leading-snug">
                        <span className="text-slate-600 dark:text-slate-300">
                          {notification.recipient_address}
                        </span>
                        {notification.recipient_address_source === "REQUEST" && (
                          <span
                            className="ml-1 rounded bg-amber-100 px-1 py-px text-[10px] font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-400"
                            title="Supplied by the caller, not read from the identity authority"
                          >
                            caller-supplied
                          </span>
                        )}
                      </span>
                    ) : notification.channel === "IN_APP" ? (
                      <span className="mt-1 block text-[11px] text-slate-400 dark:text-slate-500">
                        in-app &mdash; no external address
                      </span>
                    ) : null}
                  </td>
                  <td className={cn(CELL, "text-slate-500 dark:text-slate-400")}>
                    {notification.source_event_type ? (
                      <>
                        {notification.source_event_type}
                        {notification.source_reference && (
                          <span className="block text-[11px]">{notification.source_reference}</span>
                        )}
                      </>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500">—</span>
                    )}
                  </td>
                  <td className={cn(CELL, "whitespace-nowrap text-slate-500 dark:text-slate-400")}>
                    {formatDateTime(notification.created_at)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}