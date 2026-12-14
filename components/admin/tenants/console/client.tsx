"use client";

// Small browser-side pieces of the Tenants & Entities register.

/** Ticks or clears every row box that belongs to the export form. */
export function SelectAll({ form }: { form: string }) {
  return (
    <input
      type="checkbox"
      aria-label="Select all rows on this page for export"
      className="h-[13px] w-[13px] rounded-[3px] border-slate-300 accent-[#173f6e] dark:border-slate-600"
      onChange={(e) => {
        const on = e.currentTarget.checked;
        document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][name="ids"][form="${form}"]`).forEach((b) => {
          b.checked = on;
        });
      }}
    />
  );
}
