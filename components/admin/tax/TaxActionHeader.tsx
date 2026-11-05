"use client";

import { useState, useEffect, useCallback, useSyncExternalStore } from "react";
import {
  Plus,
  Calculator,
  FileCheck,
  CheckCircle2,
  X,
  ChevronRight,
  Loader2,
  Server,
  Zap,
  AlertCircle,
  Download,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import { exportToCSV } from "@/lib/export";
import type { TaxHealthResponse } from "@/app/api/backend/tax-health/route";

// ── New-Rule overlay ───────────────────────────────────────────────────────────
function NewRuleModal({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ rule_id: string; rule_code: string } | null>(null);
  const [form, setForm] = useState({
    jurisdiction: "uk-gov-01",
    category: "VAT",
    rate: "20",
    effectiveFrom: new Date().toISOString().split("T")[0],
  });

  async function handleSubmit() {
    if (form.rate.trim() === "" || !Number.isFinite(Number(form.rate))) {
      setError("Enter the tax rate as a number.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const ruleCode = `${form.jurisdiction}-${form.category}-${form.effectiveFrom.replace(/-/g, "")}`;
      const res = await fetch("/api/v1/tax-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jurisdiction_id: form.jurisdiction,
          rule_code: ruleCode,
          name: `${form.category} Rule — ${form.jurisdiction} (${form.rate}%)`,
          category: form.category,
          tax_rate_percentage: Number(form.rate),
          effective_from: form.effectiveFrom,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(res.status === 401 ? "Your session has expired — sign in again." : json?.error ?? `tax-rules-svc rejected the write (${res.status})`);
      }
      const raw = json?.rule ?? json?.data ?? json ?? {};
      setCreated({
        rule_id: String(raw.rule_id ?? "—"),
        rule_code: String(raw.rule_code || ruleCode),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create tax rule");
    }
    setSubmitting(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 dark:bg-emerald-500/20">
              <Plus className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            </span>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">New Tax Rule</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Step indicator */}
        <div className="flex border-b border-slate-100 dark:border-slate-800">
          {["Jurisdiction", "Rate & Category", "Review"].map((label, i) => (
            <div
              key={label}
              className={`flex-1 py-2.5 text-center text-[11px] font-medium transition-colors ${step === i + 1
                ? "border-b-2 border-emerald-500 text-emerald-600 dark:text-emerald-400"
                : "text-slate-400 dark:text-slate-500"
                }`}
            >
              {label}
            </div>
          ))}
        </div>

        {/* Body */}
        <div className="p-5">
          {created ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-500" />
              <p className="font-semibold text-slate-800 dark:text-slate-200">Tax rule created</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rule <span className="font-mono text-slate-700 dark:text-slate-300">{created.rule_code}</span>{" "}
                (ID {created.rule_id}) registered with tax-rules-svc (:8125) and is pending activation.
              </p>
              <button
                onClick={onClose}
                className="mt-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 transition-colors"
              >
                Done
              </button>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <AlertCircle className="h-10 w-10 text-red-500" />
              <p className="font-semibold text-slate-800 dark:text-slate-200">Could not create rule</p>
              <p className="max-w-xs text-xs text-slate-500 dark:text-slate-400">{error}</p>
              <div className="flex gap-2">
                <button
                  onClick={() => setError(null)}
                  className="mt-1 rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
                >
                  Try again
                </button>
                <button
                  onClick={onClose}
                  className="mt-1 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          ) : step === 1 ? (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Jurisdiction
                </label>
                <select
                  value={form.jurisdiction}
                  onChange={(e) => setForm((f) => ({ ...f, jurisdiction: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="uk-gov-01">🇬🇧 United Kingdom (HMRC)</option>
                  <option value="us-fed-01">🇺🇸 United States (IRS)</option>
                  <option value="sg-iras-01">🇸🇬 Singapore (IRAS)</option>
                  <option value="de-bzst-01">🇩🇪 Germany (BZSt)</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Effective From
                </label>
                <input
                  type="date"
                  value={form.effectiveFrom}
                  onChange={(e) => setForm((f) => ({ ...f, effectiveFrom: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                />
              </div>
            </div>
          ) : step === 2 ? (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Tax Category
                </label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {["VAT", "GST", "CORPORATE_INCOME", "WITHHOLDING", "EXCISE", "CUSTOMS"].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Tax Rate (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={form.rate}
                  onChange={(e) => setForm((f) => ({ ...f, rate: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Review the new rule before registering:
              </p>
              {[
                ["Jurisdiction", form.jurisdiction],
                ["Category", form.category],
                ["Rate", `${form.rate}%`],
                ["Effective From", form.effectiveFrom],
                ["Target Service", "tax-rules-svc (:8125)"],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">{label}</span>
                  <span className="font-medium text-slate-800 dark:text-slate-200 font-mono">{value}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        {!created && !error && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <button
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              disabled={step === 1}
              className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 disabled:opacity-30 transition-colors"
            >
              Back
            </button>
            {step < 3 ? (
              <button
                onClick={() => setStep((s) => s + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 transition-colors"
              >
                Next <ChevronRight className="h-3 w-3" />
              </button>
            ) : (
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors"
              >
                {submitting ? (
                  <><Loader2 className="h-3 w-3 animate-spin" /> Registering…</>
                ) : (
                  <><CheckCircle2 className="h-3 w-3" /> Create Rule</>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Determination Wizard overlay ───────────────────────────────────────────────
type DeterminationResult = {
  determination_id: string;
  rule_id?: string;
  taxable_amount?: number;
  tax_rate_percentage?: number;
  calculated_tax_amount?: number;
  status: string;
};

/**
 * Evaluate one supply in tax-determination-svc.
 *
 * Every input is the reader's. This used to post a fixed demo transaction
 * (a hardcoded legal entity, us-fed-01, 100,000 USD) without the TAX-03 inputs
 * the service requires, so it was always refused with 400; on success it
 * filled gaps with an invented rule, a 20% rate and 20,000 tax, behind a timed
 * "pipeline" animation. The legal entity and evaluator are the session's.
 */
function DeterminationWizard({ onClose }: { onClose: () => void }) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DeterminationResult | null>(null);
  const [form, setForm] = useState({
    transaction_id: "",
    jurisdiction_id: "",
    tax_category: "",
    gross_amount: "",
    currency: "",
    seller_party_id: "",
    buyer_party_id: "",
    supply_jurisdiction_id: "",
    supply_date: "",
    product_classification: "",
    supply_kind: "",
    supply_type: "",
    buyer_tax_registration_id: "",
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  // The buyer's registration is needed only for B2B (the service enforces it).
  const complete =
    Object.entries(form).every(([k, v]) => k === "buyer_tax_registration_id" || v.trim() !== "") &&
    Number(form.gross_amount) > 0 &&
    (form.supply_type !== "B2B" || form.buyer_tax_registration_id.trim() !== "");

  async function run() {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/tax-determinations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          gross_amount: Number(form.gross_amount),
          buyer_tax_registration_id: form.buyer_tax_registration_id.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          res.status === 401
            ? "Your session has expired — sign in again."
            : json?.error ?? `tax-determination-svc refused the evaluation (${res.status})`,
        );
      }
      const raw = json?.determination ?? json?.data ?? json ?? {};
      setResult({
        determination_id: String(raw.determination_id ?? "—"),
        rule_id: raw.rule_id ? String(raw.rule_id) : undefined,
        taxable_amount: raw.taxable_amount != null ? Number(raw.taxable_amount) : undefined,
        tax_rate_percentage: raw.tax_rate_percentage != null ? Number(raw.tax_rate_percentage) : undefined,
        calculated_tax_amount: raw.calculated_tax_amount != null ? Number(raw.calculated_tax_amount) : undefined,
        status: String(raw.status ?? ""),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed");
    } finally {
      setRunning(false);
    }
  }

  const fields: [keyof typeof form, string, string?][] = [
    ["transaction_id", "Transaction ID"],
    ["jurisdiction_id", "Jurisdiction ID"],
    ["tax_category", "Tax category"],
    ["gross_amount", "Gross amount", "number"],
    ["currency", "Currency (ISO 4217)"],
    ["seller_party_id", "Seller party ID"],
    ["buyer_party_id", "Buyer party ID"],
    ["supply_jurisdiction_id", "Place of supply (jurisdiction ID)"],
    ["supply_date", "Supply date", "date"],
    ["product_classification", "Product classification"],
  ];
  const fmt = (n?: number) => (n == null ? "—" : `${n.toLocaleString("en-US")} ${form.currency}`);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-500/20">
              <Calculator className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            </span>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Evaluate Determination</h2>
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 space-y-3">
          {result ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-500/20 dark:bg-emerald-500/10">
              {([
                ["Determination", result.determination_id],
                ["Rule applied", result.rule_id ?? "—"],
                ["Taxable base", fmt(result.taxable_amount)],
                ["Rate", result.tax_rate_percentage == null ? "—" : `${result.tax_rate_percentage}%`],
                ["Calculated tax", fmt(result.calculated_tax_amount)],
                ["Status", result.status || "—"],
              ] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between text-xs mt-1.5 first:mt-0">
                  <span className="text-slate-500 dark:text-slate-400">{k}</span>
                  <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{v}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {fields.map(([k, label, type]) => (
                <div key={k}>
                  <label htmlFor={`det-${k}`} className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">{label}</label>
                  <input id={`det-${k}`} type={type ?? "text"} value={form[k]} onChange={set(k)} className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:bg-slate-800 dark:border-slate-700" />
                </div>
              ))}
              <div>
                <label htmlFor="det-supply_kind" className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Supply kind</label>
                <select id="det-supply_kind" value={form.supply_kind} onChange={set("supply_kind")} className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:bg-slate-800 dark:border-slate-700">
                  <option value="">Select…</option>
                  <option value="GOODS">Goods</option>
                  <option value="SERVICES">Services</option>
                  <option value="DIGITAL_SERVICES">Digital services</option>
                </select>
              </div>
              <div>
                <label htmlFor="det-supply_type" className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Supply type</label>
                <select id="det-supply_type" value={form.supply_type} onChange={set("supply_type")} className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:bg-slate-800 dark:border-slate-700">
                  <option value="">Select…</option>
                  <option value="B2B">B2B</option>
                  <option value="B2C">B2C</option>
                  <option value="B2G">B2G</option>
                </select>
              </div>
              {form.supply_type === "B2B" && (
                <div className="col-span-2">
                  <label htmlFor="det-buyer_tax_registration_id" className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Buyer tax registration (place of supply)</label>
                  <input id="det-buyer_tax_registration_id" type="text" value={form.buyer_tax_registration_id} onChange={set("buyer_tax_registration_id")} className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:bg-slate-800 dark:border-slate-700" />
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-500/20 dark:bg-red-500/10">
              <AlertCircle className="h-4 w-4 text-red-500 mt-0.5 shrink-0" />
              <p className="text-xs text-red-700 dark:text-red-300">{error}</p>
            </div>
          )}
        </div>
        <div className="flex justify-end border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
          {result ? (
            <button onClick={onClose} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 transition-colors">
              <CheckCircle2 className="h-3 w-3" /> Done
            </button>
          ) : (
            <button onClick={run} disabled={running || !complete} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 transition-colors">
              {running ? <><Loader2 className="h-3 w-3 animate-spin" /> Evaluating…</> : <>Run Evaluation <ChevronRight className="h-3 w-3" /></>}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Filing assembly overlay ────────────────────────────────────────────────────
type FilingResult = {
  draft_id: string;
  validation_status: string;
  filing_type: string;
  period_key: string;
  block_reasons?: string;
};

/**
 * Create a filing draft, validate it, then finalize it.
 *
 * Every value is the reader's. This used to create a fixed HMRC VAT100 draft
 * for 2026-Q2 (hardcoded entity, figures and evidence reference) and finalize
 * it straight away; the service refuses to finalize an unvalidated draft, so
 * it always failed. Validation consults evidence-requirements-svc and may
 * leave the draft BLOCKED, which is reported rather than finalized.
 */
function FilingAssemblyPanel({ onClose }: { onClose: () => void }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FilingResult | null>(null);
  const [form, setForm] = useState({
    jurisdiction_id: "",
    filing_type: "",
    period_key: "",
    due_date: "",
    payload_data: "",
    evidence_manifest_ref: "",
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const complete = ["jurisdiction_id", "filing_type", "period_key", "due_date", "payload_data"].every(
    (k) => form[k as keyof typeof form].trim() !== "",
  );

  async function post(path: string, body: unknown) {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(
        res.status === 401
          ? "Your session has expired — sign in again."
          : json?.error ?? `filing-preparation-svc refused the request (${res.status})`,
      );
    }
    return (json?.draft ?? json?.data ?? json ?? {}) as Record<string, unknown>;
  }

  async function assemble() {
    try {
      JSON.parse(form.payload_data);
    } catch {
      setError("Filing payload must be valid JSON.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const draft = await post("/api/v1/filing-preparation/drafts", {
        ...form,
        ...(form.evidence_manifest_ref ? {} : { evidence_manifest_ref: undefined }),
      });
      const draftId = String(draft.draft_id ?? "");
      if (!draftId) throw new Error("filing-preparation-svc returned no draft id.");
      const validated = await post(`/api/v1/filing-preparation/drafts/${encodeURIComponent(draftId)}/validate`, {});
      const finalRecord =
        validated.validation_status === "PREPARED"
          ? await post(`/api/v1/filing-preparation/drafts/${encodeURIComponent(draftId)}/finalize`, {})
          : validated;
      setResult({
        draft_id: draftId,
        validation_status: String(finalRecord.validation_status ?? ""),
        filing_type: form.filing_type,
        period_key: form.period_key,
        block_reasons: finalRecord.block_reasons ? String(finalRecord.block_reasons) : undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Filing assembly failed");
    }
    setSubmitting(false);
  }

  const ready = result?.validation_status === "READY_FOR_SUBMISSION";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-500/20">
              <FileCheck className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            </span>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Assemble Filing</h2>
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        {result ? (
          <div className="flex flex-col items-center gap-3 p-8 text-center">
            {ready ? <CheckCircle2 className="h-10 w-10 text-emerald-500" /> : <AlertCircle className="h-10 w-10 text-amber-500" />}
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              {ready ? "Ready for submission" : "Draft created but not finalized"}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {result.filing_type} · {result.period_key} (draft {result.draft_id}).{" "}
              {ready
                ? "Nothing has been sent to an authority."
                : result.block_reasons ?? "Validation did not pass, so it was not finalized."}
            </p>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-mono font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {result.validation_status || "—"}
            </span>
            <button onClick={onClose} className="mt-2 rounded-lg bg-slate-800 px-4 py-2 text-xs font-medium text-white hover:bg-slate-700 transition-colors">Done</button>
          </div>
        ) : (
          <>
            <div className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                {([
                  ["jurisdiction_id", "Jurisdiction ID", "text"],
                  ["filing_type", "Filing type", "text"],
                  ["period_key", "Period", "text"],
                  ["due_date", "Due date", "date"],
                ] as const).map(([k, label, type]) => (
                  <div key={k}>
                    <label htmlFor={`fil-${k}`} className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">{label}</label>
                    <input id={`fil-${k}`} type={type} value={form[k]} onChange={set(k)} className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:bg-slate-800 dark:border-slate-700" />
                  </div>
                ))}
              </div>
              <div>
                <label htmlFor="fil-payload" className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Filing payload (JSON)</label>
                <textarea id="fil-payload" rows={4} value={form.payload_data} onChange={set("payload_data")} className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:bg-slate-800 dark:border-slate-700 font-mono" />
              </div>
              <div>
                <label htmlFor="fil-evidence" className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Evidence manifest reference (optional)</label>
                <input id="fil-evidence" type="text" value={form.evidence_manifest_ref} onChange={set("evidence_manifest_ref")} className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:bg-slate-800 dark:border-slate-700" />
              </div>
              {error && (
                <div className="flex items-center gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-500/20 dark:bg-red-500/10">
                  <AlertCircle className="h-4 w-4 text-red-500 mt-0.5 shrink-0" />
                  <p className="text-xs text-red-700 dark:text-red-300">{error}</p>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <button onClick={onClose} disabled={submitting} className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 disabled:opacity-40 transition-colors">Cancel</button>
              <button
                onClick={assemble}
                disabled={submitting || !complete}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-amber-600 disabled:opacity-60 transition-colors"
              >
                {submitting ? <><Loader2 className="h-3 w-3 animate-spin" /> Working…</> : <><FileCheck className="h-3 w-3" /> Create, validate, finalize</>}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Service Health Strip (live) ────────────────────────────────────────────────
const emptySubscribe = () => () => {};

function ServiceHealthStrip() {
  const [health, setHealth] = useState<TaxHealthResponse | null>(null);
  const [loading, setLoading] = useState(false);
  // Tracks whether we are in a post-hydration client environment.
  // Until this is true we never render disabled=true so SSR matches client.
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const fetchHealth = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/backend/tax-health", {
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data: TaxHealthResponse = await res.json();
        setHealth(data);
      }
    } catch {
      setHealth(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial probe deferred
    const first = setTimeout(fetchHealth, 50);
    // Re-probe every 30 seconds
    const interval = setInterval(fetchHealth, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
  }, [fetchHealth]);

  // Only disable the button client-side (post-mount) to avoid SSR mismatch.
  const isDisabled = mounted && loading;

  const checkedAt = health?.checkedAt
    ? new Date(health.checkedAt).toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    })
    : null;

  return (
    <div className="flex flex-wrap gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-2.5 dark:border-slate-800 dark:bg-slate-800/30">
      <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mr-1">
        <Server className="h-3 w-3" /> Services:
      </span>

      {loading && !health ? (
        // Skeleton while probing
        Array.from({ length: 7 }).map((_, i) => (
          <span
            key={i}
            className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-mono text-slate-400 dark:bg-slate-900 dark:border-slate-700 animate-pulse"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
            :{8124 + i + 1}
          </span>
        ))
      ) : health ? (
        health.services.map((svc) => (
          <span
            key={svc.port}
            title={`${svc.name} — ${svc.status}`}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-mono transition-colors ${svc.status === "up"
                ? "bg-white border-slate-200 text-slate-600 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-400"
                : "bg-red-50 border-red-200 text-red-600 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400"
              }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${svc.status === "up" ? "bg-emerald-500" : "bg-red-500"
                }`}
            />
            :{svc.port}
          </span>
        ))
      ) : (
        <span className="inline-flex items-center gap-1 text-[11px] text-red-500 dark:text-red-400">
          <WifiOff className="h-3 w-3" /> Health probe failed
        </span>
      )}

      <div className="ml-auto flex items-center gap-2">
        {health && (
          <span
            className={`inline-flex items-center gap-1 text-[11px] ${health.allUp
                ? "text-emerald-600 dark:text-emerald-400"
                : health.upCount > 0
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-red-500 dark:text-red-400"
              }`}
          >
            {health.allUp ? (
              <><Zap className="h-3 w-3" /> All nominal</>
            ) : health.upCount > 0 ? (
              <><AlertCircle className="h-3 w-3" /> {health.upCount}/{health.total} up</>
            ) : (
              <><WifiOff className="h-3 w-3" /> All services down</>
            )}
          </span>
        )}
        <button
          onClick={fetchHealth}
          disabled={isDisabled}
          title="Re-probe service health"
          className="rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 disabled:opacity-40 transition-colors"
        >
          <RefreshCw className={`h-3 w-3 ${isDisabled ? "animate-spin" : ""}`} />
        </button>
        {checkedAt && (
          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
            {checkedAt}
          </span>
        )}
      </div>
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────
type Modal = "new-rule" | "determination" | "filing" | null;

export function TaxActionHeader() {
  const [modal, setModal] = useState<Modal>(null);

  return (
    <>
      {/* Overlay portals */}
      {modal === "new-rule" && <NewRuleModal onClose={() => setModal(null)} />}
      {modal === "determination" && <DeterminationWizard onClose={() => setModal(null)} />}
      {modal === "filing" && <FilingAssemblyPanel onClose={() => setModal(null)} />}

      <div className="rounded-xl border border-slate-200 bg-white/90 backdrop-blur-md shadow-sm dark:border-slate-800 dark:bg-slate-900/90 overflow-hidden">
        {/* Top toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Tax Domain — 7 Services
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              id="tax-action-new-rule"
              onClick={() => setModal("new-rule")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all"
            >
              <Plus className="h-3.5 w-3.5" />
              New Tax Rule
            </button>
            <button
              id="tax-action-evaluate"
              onClick={() => setModal("determination")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 active:scale-95 transition-all"
            >
              <Calculator className="h-3.5 w-3.5 text-blue-500" />
              Evaluate Determination
            </button>
            <button
              id="tax-action-assemble"
              onClick={() => setModal("filing")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 active:scale-95 transition-all"
            >
              <FileCheck className="h-3.5 w-3.5 text-amber-500" />
              Assemble Filing
            </button>
            <button
              id="tax-action-export-csv"
              onClick={async () => {
                try {
                  const res = await fetch("/api/v1/tax-rules");
                  const json = await res.json().catch(() => ({}));
                  // A failed read must not export as an empty or partial register.
                  if (!res.ok || !Array.isArray(json.tax_rules)) {
                    throw new Error(res.status === 401 ? "session expired" : json.error ?? `HTTP ${res.status}`);
                  }
                  const rules: Array<{ rule_id: string; category: string; jurisdiction_id: string; status: string; tax_rate_percentage: number; effective_from: string }> = json.tax_rules ?? [];
                  const JUR_MAP: Record<string, string> = {
                    "uk-gov-01": "UK (HMRC)", "us-fed-01": "US (IRS)",
                    "sg-iras-01": "SG (IRAS)", "de-bzst-01": "DE (BZSt)",
                  };
                  const AUTH_MAP: Record<string, string> = {
                    "uk-gov-01": "HMRC", "us-fed-01": "IRS",
                    "sg-iras-01": "IRAS", "de-bzst-01": "BZSt",
                  };
                  const rows = rules.map((r) => ({
                    rule_id: r.rule_id,
                    category: r.category,
                    jurisdiction: JUR_MAP[r.jurisdiction_id] ?? r.jurisdiction_id,
                    authority: AUTH_MAP[r.jurisdiction_id] ?? r.jurisdiction_id,
                    status: r.status,
                    rate: `${r.tax_rate_percentage}%`,
                    effective: r.effective_from?.split("T")[0] ?? "",
                  }));
                  exportToCSV("tax_governance_report.csv", rows.length > 0 ? rows : [
                    { rule_id: "(no rules found)", category: "", jurisdiction: "", authority: "", status: "", rate: "", effective: "" },
                  ]);
                } catch (err) {
                  window.alert(`Export failed: tax-rules-svc could not be read (${err instanceof Error ? err.message : "unknown error"}).`);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 active:scale-95 transition-all"
            >
              <Download className="h-3.5 w-3.5 text-emerald-500" />
              Export Report (CSV)
            </button>
          </div>
        </div>

        {/* Live service health strip */}
        <ServiceHealthStrip />
      </div>
    </>
  );
}
