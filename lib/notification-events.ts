/**
 * Window event fired after the signed-in person's notices change in this tab
 * (marked read on the Notifications page). The top-bar bell listens and
 * re-reads its count at once instead of waiting for its next poll.
 */
export const NOTIFICATIONS_CHANGED = "zoiko:notifications-changed";
