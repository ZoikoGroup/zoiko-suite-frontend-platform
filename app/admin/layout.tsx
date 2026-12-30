import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { SESSION_COOKIE, decodeSession } from "@/lib/auth";
import { AdminShell } from "@/components/admin/layout";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const session = decodeSession(cookieStore.get(SESSION_COOKIE)?.value);

  const user = {
    name: session?.name ?? "Admin",
    email: session?.email ?? "",
    role: session?.role ?? "Platform Administrator",
  };

  const support = session?.supportContextId ? { subjectName: session.supportSubjectName || "the person you are helping" } : null;

  return (
    <AdminShell user={user} support={support}>
      {children}
    </AdminShell>
  );
}
