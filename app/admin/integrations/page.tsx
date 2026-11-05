import { redirect } from "next/navigation";

// This route used to be a static page: six connector cards, each with a
// hardcoded "Operational" badge and port and a description claiming live
// CMA9 banking, Workday/BambooHR, HMRC MTD, DocuSign/Adobe Sign and ECB feeds,
// none of which is connected. The live register is /admin/integration.
export default function IntegrationsPage() {
  redirect("/admin/integration");
}
