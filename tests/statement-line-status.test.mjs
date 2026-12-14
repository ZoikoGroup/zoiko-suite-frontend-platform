// D6.3: the console's reading of statement-line statuses. Run: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STATEMENT_LINE_STATUSES,
  allDecided,
  countStatuses,
  isStatementLineStatus,
  presentStatus,
} from "../lib/api/statement-line-status.ts";

// The backend's own list (bank-reconciliation-svc internal/domain/types.go). If the service gains a status, this fails
// until the console is taught it.
const BACKEND = ["UNMATCHED", "MATCHED", "EXCEPTION", "PENDING_CONFIRMATION"];

test("every status the service can return is known to the console", () => {
  assert.deepEqual([...STATEMENT_LINE_STATUSES].sort(), [...BACKEND].sort());
  for (const s of BACKEND) {
    assert.equal(isStatementLineStatus(s), true, s);
    assert.equal(presentStatus(s).known, true, s);
  }
});

test("only MATCHED is a resolved match", () => {
  for (const s of BACKEND) assert.equal(presentStatus(s).resolvedMatch, s === "MATCHED", s);
});

test("an exception is open, not resolved, and still offers a match", () => {
  const p = presentStatus("EXCEPTION");
  assert.equal(p.resolvedMatch, false);
  assert.match(p.meaning, /not a match/i);
  assert.deepEqual([...p.actions], ["match"]);
});

test("PENDING_CONFIRMATION is undecided, shown as such, and offers no single-actor action", () => {
  const p = presentStatus("PENDING_CONFIRMATION");
  assert.equal(p.undecided, true);
  assert.deepEqual([...p.actions], []);
  assert.match(p.meaning, /different person/i);
});

test("an unknown status fails closed: read-only, undecided, never a match, raw value shown", () => {
  for (const raw of ["REVERSED", "matched", "", null, undefined, "MATCHED "]) {
    const p = presentStatus(raw);
    assert.equal(p.known, false, String(raw));
    assert.equal(p.resolvedMatch, false, String(raw));
    assert.equal(p.undecided, true, String(raw));
    assert.deepEqual([...p.actions], [], String(raw));
  }
  assert.equal(presentStatus("REVERSED").label, "REVERSED");
  assert.equal(isStatementLineStatus("matched"), false);
});

test("counts keep unknown and pending out of matched and out of 'decided'", () => {
  const c = countStatuses(["MATCHED", "MATCHED", "EXCEPTION", "UNMATCHED", "PENDING_CONFIRMATION", "SOMETHING_NEW"]);
  assert.deepEqual(c, { unmatched: 1, pendingConfirmation: 1, exception: 1, matched: 2, unknown: 1, undecided: 3 });
});

test("a statement is fully decided only when nothing is unmatched, pending or unknown (exceptions may remain)", () => {
  assert.equal(allDecided(["MATCHED", "EXCEPTION"]), true);
  assert.equal(allDecided(["MATCHED", "UNMATCHED"]), false);
  assert.equal(allDecided(["MATCHED", "PENDING_CONFIRMATION"]), false);
  assert.equal(allDecided(["MATCHED", "NEW_STATUS"]), false);
  assert.equal(allDecided([]), false, "no lines proves nothing");
});
