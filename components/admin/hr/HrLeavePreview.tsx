"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui";
import {
  loadLeavePreviewAction,
  type LeavePreviewRead,
} from "@/app/admin/hr/workforce-actions";
import { CHECK_MARK, CHECK_TONE } from "@/components/admin/hr/checklist-style";

/**
 * What the leave service holds about a pending leave request, before anyone
 * decides it (spec F07). It reads only. The decision itself stays in the leave
 * service, which re-checks authorisation; this panel says what is known and
 * what is not, and never shows an unread check as passed.
 */
export function HrLeavePreview({ requestId }: { requestId: string }) {
  // Stored with the request it was read for, so a result for another request is
  // never shown and no state is set in the effect body.
  const [loaded, setLoaded] = useState<{
    requestId: string;
    read: LeavePreviewRead;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadLeavePreviewAction(requestId).then((read) => {
      if (!cancelled) setLoaded({ requestId, read });
    });
    return () => {
      cancelled = true;
    };
  }, [requestId]);

  const read = loaded?.requestId === requestId ? loaded.read : null;

  return (
    <div className="mt-5">
      <h4 className="text-sm font-bold">Decision preview</h4>
      <p className="mt-1 text-xs text-slate-500">
        What the leave service holds. This does not decide anything.
      </p>
      {!read ? (
        <p className="mt-2 text-xs text-slate-500">Loading preview…</p>
      ) : !read.ok ? (
        <p role="alert" className="mt-2 text-xs text-rose-700">
          {read.message}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-800">
          {read.lines.map((c) => (
            <li
              key={c.label}
              className="flex items-center justify-between gap-2 py-2"
            >
              <span>{c.label}</span>
              <Badge tone={CHECK_TONE[c.status]}>
                <span aria-hidden="true" className="mr-1">
                  {CHECK_MARK[c.status]}
                </span>
                {c.text}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
