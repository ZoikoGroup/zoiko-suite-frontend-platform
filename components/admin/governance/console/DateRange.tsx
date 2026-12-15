"use client";

import { useState } from "react";

/**
 * The "Decided from / to" pair of the register's More Filters. Each date bounds
 * the other (from ≤ to), so the browser refuses a range that runs backwards
 * before the form is sent, instead of the register silently finding nothing.
 */
export function DateRange({
  from,
  to,
  inputClassName,
  labelClassName,
}: {
  from?: string;
  to?: string;
  inputClassName: string;
  labelClassName: string;
}) {
  const [start, setStart] = useState(from ?? "");
  const [end, setEnd] = useState(to ?? "");
  return (
    <>
      <label className={labelClassName}>
        Decided from
        <input type="date" name="from" value={start} max={end || undefined} onChange={(e) => setStart(e.target.value)} className={inputClassName} />
      </label>
      <label className={labelClassName}>
        Decided to
        <input type="date" name="to" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} className={inputClassName} />
      </label>
    </>
  );
}
