// The old "Access policies & tools" page. Every tool it had is now on the
// Secret Vault page itself (details card and the Audit log tab), so this route
// only sends old links and bookmarks there.

import { redirect } from "next/navigation";

export default function SecretVaultToolsMoved(): never {
  redirect("/admin/secrets");
}
