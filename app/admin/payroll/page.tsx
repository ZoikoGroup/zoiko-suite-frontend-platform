import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/admin/shared";
import { PayrollConsole } from "@/components/admin/payroll/PayrollConsole";
import { currentSession } from "@/lib/authz-inbox";
import type { ApiResult } from "@/lib/api/client";
import { listEmployees } from "@/lib/api/hr";
import {
  listBenefitPlans,
  listCompensationStructures,
  listPayrollExceptions,
  listPayrollRuns,
  listPayrollTaxProfiles,
} from "@/lib/api/payroll";

export const metadata: Metadata = { title: "Payroll | Zoiko Suite" };

/** Serializable read result for the client console: the message, never a guess. */
function read<T>(
  r: ApiResult<T>,
): { ok: true; data: T } | { ok: false; message: string } {
  return r.ok
    ? { ok: true, data: r.data }
    : { ok: false, message: r.error.message };
}

export default async function PayrollPage() {
  const current = await currentSession();
  if (!current) redirect("/login");
  const { identity } = current;

  const [runs, exceptions, structures, plans, taxProfiles, employees] =
    await Promise.all([
      listPayrollRuns(identity),
      listPayrollExceptions(identity),
      listCompensationStructures(identity),
      listBenefitPlans(identity),
      listPayrollTaxProfiles(identity),
      listEmployees(identity),
    ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payroll Console"
        description="Multi-entity payroll runs, statutory checks, approval gates and payment readiness, read live from each owning service with your session."
      />
      <PayrollConsole
        asOf={new Date().toLocaleString("en-GB", {
          dateStyle: "medium",
          timeStyle: "short",
        })}
        runs={read(runs)}
        viewerId={identity.principalId}
        exceptions={read(exceptions)}
        structures={read(structures)}
        plans={read(plans)}
        taxProfiles={read(taxProfiles)}
        employees={(employees.ok ? employees.data : []).map((e) => ({
          id: e.employee_id,
          name: `${e.first_name} ${e.last_name}`,
        }))}
      />
    </div>
  );
}
