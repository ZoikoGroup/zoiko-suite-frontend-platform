# Fewer refusal rows in the Governance Log — design (16 Dec 2026)

## Intent

One person without access produced ~59 ledger rows in 15 minutes during the
walkthrough (Step 11): every refused *internal call* became its own decision
(about 3 per page view). Denials must stay evidence (05 §6.4: logged,
attempted context kept, retrievable, alertable), but the ledger should record
*what a person tried*, not how many calls a page made. User approved both
parts on 16 Dec 2026.

## Approaches

1. **Collapse repeats where they are relayed + one check per page (chosen).**
   authorization-svc merges identical refusals inside a time bucket into one
   ledger record with an attempt count; the console stops after the first
   refused read and hides the menu link from people without access.
2. Console only: cuts calls per view to one, but 10 reloads still make 10 rows.
3. Keep everything: every refused call stays a row (today's behaviour).

## Design

**authorization-svc (relay)**
- A DENY relayed to the ledger is queued under a collapse key
  `tenant | principal | action | legal entity | bucket start`, bucket =
  `AUTHZ_LEDGER_DENY_COLLAPSE_WINDOW` (default `5m`; `0` = off, every refusal
  its own row as before). The first refusal in a bucket inserts the outbox row
  and holds it until the bucket ends (+30 s grace); later identical refusals
  update that pending row: `evaluation_context.attempts`,
  `last_attempt_at`, `last_access_decision_id`, and the title
  "Access denied: X (N attempts)". The ledger receives one record per bucket.
- Every individual check stays in `access_decision_log` (GET
  /v1/access-decisions), so nothing is lost for an investigation.
- REQUIRE_APPROVAL and probes are untouched. Migration 000051 adds
  `decision_log_outbox.collapse_key` + a unique index.
- Cost: a refusal reaches the ledger up to one window late (≤ 5 min 30 s).

**governance-decision-log-svc**
- `GET /v1/access` answers what the caller may do on the ledger
  (`read`, `replay`, `seal`) using `probe:true` checks, which
  authorization-svc records in its own log but never relays — asking "may I"
  refuses nothing.

**Console**
- Governance page: the summary is read first (unless this person was allowed
  in the last 5 minutes); if it is refused, the page shows one "No access"
  card and makes no other ledger reads.
- Sidebar: unchanged. The user decided (16 Dec 2026) that the link stays
  visible: a person without access opens the page and is told so.

## Left to the builder

Exact copy of the "No access" card; metric names.
