"use client";

import { useState } from "react";
import { JurisdictionSelect } from "@/components/admin/tax/JurisdictionSelect";
import type { JurisdictionOptions } from "@/components/admin/tax/jurisdiction-options";
import { Plus, Edit3, Vote, CheckCircle2, X, Loader2 } from "lucide-react";
import { BoardResolutionForm } from "./BoardResolutionForm";
import { DraftContractForm } from "./DraftContractForm";

/**
 * Draft a contract, from the domain header.
 *
 * A shell around DraftContractForm, like ProposeResolutionModal below. It used
 * to post {title, contract_type, status} with a prefilled title to
 * /api/v1/contracts; the service requires a counterparty, an effective date,
 * a currency and a value, so every attempt was refused with 400.
 */
function CreateContractModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="max-h-[calc(90vh/var(--ui-zoom))] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-100 dark:bg-indigo-500/20">
              <Plus className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            </span>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Create Contract Draft</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:text-slate-600">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">
          <DraftContractForm />
        </div>
      </div>
    </div>
  );
}

function DraftClauseModal({ onClose, jurisdictions }: { onClose: () => void; jurisdictions: JurisdictionOptions }) {
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("CONFIDENTIALITY");
  const [body, setBody] = useState("");
  const [jurisdiction, setJurisdiction] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState("");

  async function handleCreate() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/clauses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          category,
          body,
          jurisdiction_id: jurisdiction.trim(),
          effective_from: effectiveFrom,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(
          res.status === 401
            ? "Your session has expired — sign in again."
            : data.error === "missing_fields"
              ? `Required: ${(data.fields ?? []).join(", ")}`
              : data.error || `clause-template-svc refused the clause (HTTP ${res.status})`,
        );
        setSubmitting(false);
        return;
      }
    } catch (err) {
      console.warn("clause create failed:", err);
      setError("The console API could not be reached.");
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    setDone(true);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-purple-100 dark:bg-purple-500/20">
              <Edit3 className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
            </span>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Draft Clause</h2>
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-slate-400 hover:text-slate-600">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">
          {done ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-500" />
              <p className="font-semibold text-slate-800 dark:text-slate-200">Clause Drafted</p>
              <p className="text-xs text-slate-500">Recorded in clause-template-svc as a draft. It needs legal review and approval before use.</p>
              <button onClick={onClose} className="mt-2 rounded-lg bg-purple-600 px-4 py-2 text-xs font-medium text-white">Done</button>
            </div>
          ) : (
            <div className="space-y-4">
              {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-2.5 dark:bg-red-500/10 dark:border-red-500/20">
                  <p className="text-xs text-red-700 dark:text-red-300">{error}</p>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Clause Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Confidentiality Clause"
                  className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:bg-slate-800 dark:border-slate-700"
                >
                  <option value="CONFIDENTIALITY">Confidentiality</option>
                  <option value="INDEMNIFICATION">Indemnification</option>
                  <option value="TERMINATION">Termination</option>
                  <option value="LIABILITY">Liability</option>
                  <option value="GOVERNING_LAW">Governing Law</option>
                  <option value="PAYMENT_TERMS">Payment Terms</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <JurisdictionSelect
                    id="clause-jurisdiction"
                    name="jurisdiction_id"
                    label="Jurisdiction"
                    options={jurisdictions}
                    value={jurisdiction}
                    onChange={setJurisdiction}
                    labelClassName="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label htmlFor="clause-effective-from" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Effective from</label>
                  <input
                    id="clause-effective-from"
                    type="date"
                    value={effectiveFrom}
                    onChange={(e) => setEffectiveFrom(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Clause Body</label>
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Enter the clause text..."
                  rows={4}
                  className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
              <button
                onClick={handleCreate}
                disabled={submitting || !title || !body || !jurisdiction.trim() || !effectiveFrom}
                className="w-full rounded-lg bg-purple-600 py-2 text-xs font-medium text-white flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Create Clause"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Propose a resolution, from the domain header.
 *
 * This is a shell around BoardResolutionForm rather than a second form. It used
 * to be its own implementation, POSTing to /api/v1/resolutions — a route that
 * writes nothing and answers 501 `not_implemented`, which the modal then showed
 * to the reader verbatim as its error. So the button could not work, and when it
 * failed it failed in machine codes.
 *
 * Reusing the real form fixes both at once: the write goes through the Server
 * Action that reaches board-resolutions-svc, and the outcome is read back in
 * plain English by the same component the register uses. It also means the two
 * places a resolution can be proposed cannot drift apart.
 *
 * The meeting picker is empty here — the header has no server-side read to draw
 * the diary from — so a resolution proposed from this modal is standalone. The
 * form already handles that case, since the service treats the meeting as
 * optional.
 */
function ProposeResolutionModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="max-h-[calc(90vh/var(--ui-zoom))] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 dark:bg-emerald-500/20">
              <Vote className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Put a resolution to the board
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Proposing it decides nothing — someone else has to pass it
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-slate-400 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">
          <BoardResolutionForm meetings={[]} />
        </div>
      </div>
    </div>
  );
}

export function LegalActionHeader({ jurisdictions }: { jurisdictions: JurisdictionOptions }) {
  const [modal, setModal] = useState<string | null>(null);

  return (
    <>
      {modal === "create" && <CreateContractModal onClose={() => setModal(null)} />}
      {modal === "clause" && <DraftClauseModal jurisdictions={jurisdictions} onClose={() => setModal(null)} />}
      {modal === "resolution" && <ProposeResolutionModal onClose={() => setModal(null)} />}

      <div className="rounded-xl border border-slate-200 bg-white/90 backdrop-blur-md shadow-sm dark:border-slate-800 dark:bg-slate-900/90 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Writes go to the Block 6 legal services; each refusal is shown as the service gave it.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setModal("create")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Contract
            </button>
            <button
              onClick={() => setModal("clause")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Edit3 className="h-3.5 w-3.5 text-purple-500" />
              Draft Clause
            </button>
            <button
              onClick={() => setModal("resolution")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Vote className="h-3.5 w-3.5 text-emerald-500" />
              Propose Resolution
            </button>
          </div>
        </div>

      </div>
    </>
  );
}
