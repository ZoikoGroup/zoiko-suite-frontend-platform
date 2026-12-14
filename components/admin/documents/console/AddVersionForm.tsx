"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui";
import { ResultBanner } from "@/components/admin/shared";
import { FIELD, HINT, LABEL } from "@/components/admin/shared/form";
import { addVersionAction } from "@/app/admin/documents/actions";
import { IDLE_ADD_VERSION, type AddVersionState } from "@/app/admin/documents/state";

const TONE = { added: "success", refused: "warning", unauthorized: "error", error: "error", idle: "neutral" } as const;

/** Strip the `data:<mime>;base64,` prefix a FileReader data URL carries. */
function splitDataUrl(dataUrl: string): { contentType: string; base64: string } {
  const match = /^data:([^;]*);base64,([\s\S]*)$/.exec(dataUrl);
  if (!match) return { contentType: "application/octet-stream", base64: "" };
  return { contentType: match[1] || "application/octet-stream", base64: match[2] };
}

/** Appends a version. The previous one is never rewritten, and the vault scans the new bytes first. */
export function AddVersionForm({ documentId }: { documentId: string }) {
  const [state, action, pending] = useActionState<AddVersionState, FormData>(addVersionAction, IDLE_ADD_VERSION);
  const [file, setFile] = useState<{ name: string; contentType: string; base64: string } | null>(null);
  const [reading, setReading] = useState(false);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    if (!picked) {
      setFile(null);
      return;
    }
    setReading(true);
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(picked);
    });
    const { contentType, base64 } = splitDataUrl(dataUrl);
    setFile({ name: picked.name, contentType, base64 });
    setReading(false);
  }

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="document_id" value={documentId} />
      <input type="hidden" name="content_base64" value={file?.base64 ?? ""} />
      <input type="hidden" name="content_type" value={file?.contentType ?? ""} />
      <div>
        <label className={LABEL} htmlFor="new_version_file">
          New version
        </label>
        <input className={FIELD} id="new_version_file" type="file" onChange={onPick} required />
        <p className={HINT}>{file ? `${file.name} — ${file.contentType}` : "The current version stays exactly as filed; this becomes the next version."}</p>
      </div>
      <Button type="submit" disabled={pending || reading || !file}>
        {pending ? "Adding…" : reading ? "Reading file…" : "Add version"}
      </Button>
      <ResultBanner tone={TONE[state.status]} message={state.status === "idle" ? undefined : state.message} />
    </form>
  );
}
