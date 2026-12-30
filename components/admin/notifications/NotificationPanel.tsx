import { CloudOff, BellOff, BellRing, ShieldOff } from "lucide-react";
import { PanelEmptyState } from "@/components/admin/shared";
import { currentSession } from "@/lib/authz-inbox";
import {
  listNotifications,
  explainNotificationError,
  type Notification,
} from "@/lib/api/notifications";
import { NotificationTable } from "./NotificationTable";

/**
 * The delivery register.
 *
 * Scoped to the session's legal entity, and that is load-bearing rather than
 * cosmetic: notification-svc authorizes a list read against the legal entity
 * it is given (403 without a NOTIFICATION_VIEW grant there). A request that
 * omits it is treated as the caller asking for their OWN inbox and is filtered
 * to notifications addressed to them — which is not what a register is. Sending
 * the entity is what makes this the entity's register, and what makes the read
 * authorized instead of merely tenant-filtered.
 */
/** The most rows one read returns (the service's maximum). */
const REGISTER_LIMIT = 500;

export async function NotificationPanel() {
  const current = await currentSession();

  if (!current?.session.email) {
    return (
      <PanelEmptyState
        icon={BellOff}
        label="Sign in to read the register"
        hint="The delivery register is scoped to the signed-in tenant."
      />
    );
  }

  // The whole session identity, envelope included (17 Dec 2026: this read used
  // to go out with three hand-copied fields and no envelope, an unverified claim).
  // 500 rows, the service's maximum: the default of 100 silently hid everything
  // older, and the register said nothing about it.
  const result = await listNotifications({
    identity: current.identity,
    legalEntityId: current.identity.legalEntityId,
    limit: REGISTER_LIMIT,
  });

  if (!result.ok) {
    const e = result.error;
    // A refusal is the service answering, not the service missing: saying "could
    // not be reached" after a 403 sent people looking for an outage.
    if (e.status === 403) {
      return (
        <PanelEmptyState
          icon={ShieldOff}
          tone="warning"
          label="You cannot read this entity's register"
          hint="notification-svc refused the read: your role does not hold NOTIFICATION_VIEW on this legal entity. Your own notices are on the Notifications page."
        />
      );
    }
    const unreachable = e.kind === "unreachable" || e.kind === "timeout";
    return (
      <PanelEmptyState
        icon={CloudOff}
        tone="warning"
        label="Delivery register unavailable"
        hint={
          unreachable
            ? `${explainNotificationError(e.message)} — the service itself could not be reached, so this is not a filter problem.`
            : `notification-svc answered but did not return the register: ${explainNotificationError(e.message)}`
        }
      />
    );
  }

  const notifications: Notification[] = result.data;

  if (notifications.length === 0) {
    return (
      <PanelEmptyState
        icon={BellRing}
        label="No notifications on record"
        hint="Send one from the form above — it appears here with its delivery status."
      />
    );
  }

  return (
    <>
      {notifications.length >= REGISTER_LIMIT && (
        <p className="mb-3 text-[12px] text-amber-700 dark:text-amber-300" data-testid="nt-register-capped">
          Showing the newest {REGISTER_LIMIT} deliveries. Older ones are on record but not listed here.
        </p>
      )}
      <NotificationTable notifications={notifications} />
    </>
  );
}