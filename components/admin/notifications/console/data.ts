// Notifications & Communications: the reads one render needs, live with the
// reader's own session.
//
// - The reader's own notices (GET /v1/notifications/ with no entity): the
//   service forces the recipient to the caller, so this needs no grant and can
//   never show anyone else's inbox.
// - The session entity's delivery register (NOTIFICATION_VIEW there), for the
//   channel health card and the delivery-exception KPI. Without that grant the
//   reader's own notices stand in, and the card says so.
// - Their own delivery preferences, for the Preferences dialog.
// - The entity registry, for entity names.

import { cache } from "react";
import type { SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import {
  explainNotificationError,
  getMyPreferences,
  listNotifications,
  type Notification,
  type NotificationPreferences,
} from "@/lib/api/notifications";
import { listEntities, type LegalEntity } from "@/lib/api/tenants";
import { groupMessages, type Message } from "@/lib/notification-inbox";

const READ_LIMIT = 500;

export type InboxData = {
  messages: Message[];
  /** The reader's own notices could not be read at all. */
  unread: boolean;
  /** Deliveries the health card and the exception KPI count. */
  deliveries: Notification[];
  /** Whose deliveries those are. */
  deliveryScope: { kind: "entity"; entityId: string } | { kind: "own" } | { kind: "none" };
  preferences: NotificationPreferences | null;
  preferencesError?: string;
  entities: LegalEntity[];
  entityName: (id: string) => string;
  problems: string[];
  now: number;
};

function why(e: ApiError): string {
  if (e.status === 401) return "it did not accept your sign-in — sign out and sign in again";
  if (e.status === 403) return "your role is not granted this read";
  if (e.status === 503) return "it could not confirm your access just now — reload in a minute";
  if (e.kind === "unreachable") return "notification-svc is not reachable";
  if (e.kind === "timeout") return "notification-svc did not answer in time";
  return explainNotificationError(e.message);
}

export const loadInbox = cache(async (identity: SessionIdentity): Promise<InboxData> => {
  const now = Date.now();
  const [mine, register, prefs, entitiesRead] = await Promise.all([
    listNotifications({ identity, limit: READ_LIMIT }),
    identity.legalEntityId
      ? listNotifications({ identity, legalEntityId: identity.legalEntityId, limit: READ_LIMIT })
      : Promise.resolve(null),
    getMyPreferences(identity),
    identity.tenantId ? listEntities(identity.tenantId, identity) : Promise.resolve(null),
  ]);

  const problems: string[] = [];
  if (!mine.ok) problems.push(`Your notices: ${why(mine.error)}.`);
  else if (mine.data.length >= READ_LIMIT) problems.push(`Only your newest ${READ_LIMIT} notices are listed.`);

  let deliveries: Notification[] = [];
  let deliveryScope: InboxData["deliveryScope"] = { kind: "none" };
  if (register?.ok) {
    deliveries = register.data;
    deliveryScope = { kind: "entity", entityId: identity.legalEntityId };
  } else {
    if (register && !register.ok && register.error.status !== 403) problems.push(`Delivery register: ${why(register.error)}.`);
    if (mine.ok) {
      deliveries = mine.data;
      deliveryScope = { kind: "own" };
    }
  }

  const entities = entitiesRead?.ok ? (entitiesRead.data ?? []) : [];
  const byId = new Map(entities.map((e) => [e.legal_entity_id, e] as const));
  const entityName = (id: string) => {
    if (!id) return "—";
    const e = byId.get(id);
    return e ? e.trading_name || e.legal_name : `${id.slice(0, 8)}…`;
  };

  return {
    messages: mine.ok ? groupMessages(mine.data) : [],
    unread: !mine.ok,
    deliveries,
    deliveryScope,
    preferences: prefs.ok ? prefs.data : null,
    preferencesError: prefs.ok ? undefined : why(prefs.error),
    entities,
    entityName,
    problems,
    now,
  };
});
