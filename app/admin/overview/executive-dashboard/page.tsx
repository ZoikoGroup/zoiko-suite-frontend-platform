import { redirect } from "next/navigation";

/**
 * The Executive Dashboard is the console's first page and lives at /admin.
 * This older address keeps working: it forwards there with its query intact.
 */
export default async function ExecutiveDashboardRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) {
    for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v]) params.append(k, one);
  }
  const s = params.toString();
  redirect(s ? `/admin?${s}` : "/admin");
}
