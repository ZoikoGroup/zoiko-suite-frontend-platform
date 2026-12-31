// The two commands that act on a child item picked in a drawer and were left without a picker: verifying a proxy
// delegation on a resolution, and independently reviewing submitted execution evidence on a contract. Same command
// shape as lib/register-commands.ts and the same Server Action. The services authorize and decide; the console shows
// their refusal as it is.
//
// Pure data. The type import is erased, so there is no import cycle with register-commands.ts.

import type { Command } from "@/lib/register-commands";

export const LEGAL_EVIDENCE_REVIEW_COMMANDS: readonly Command[] = [
  { key: "resolution_proxy_verify", kind: "resolution", when: ["PROPOSED", "OPEN"], needsSub: true, title: "Verify a proxy", service: "boardResolutions", path: "/v1/resolutions/{id}/proxy-delegations/{sub}/verify", danger: true, done: "Proxy verified.",
    description: "Confirms the proxy instrument that was recorded. Not by the person who recorded it. A proxy that is not verified does not let anyone vote the holder's entitlement.", fields: [] },
  { key: "contract_execution_review", kind: "contract", needsSub: true, title: "Review execution evidence", service: "contracts", path: "/v1/contracts/{id}/execution-evidence/{sub}/review", actor: "reviewed_by", danger: true, done: "Review recorded.",
    description: "The independent review of submitted execution evidence. Accepting records the execution with its provenance and makes the contract effective from that moment; rejecting leaves the contract unexecuted and needs a note. The reviewer must not be the submitter, the platform signatory or a named signatory. Acceptance is refused if the contract changed after the evidence was submitted.",
    fields: [{ name: "decision", label: "Decision", kind: "select", required: true, options: [["ACCEPT", "Accept the evidence"], ["REJECT", "Reject the evidence"]] }, { name: "note", label: "Note", kind: "textarea", hint: "Required when rejecting." }] },
];
