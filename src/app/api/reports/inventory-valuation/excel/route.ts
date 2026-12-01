import { NextRequest } from "next/server";
import { requireTenant } from "@/lib/auth/session";
import { getCompanyExportHeader } from "@/lib/export/companyHeader";
import { respondExport } from "@/lib/export/respondExport";
import { buildInventoryValuationTable } from "@/lib/export/reportTables";

export async function GET(request: NextRequest) {
  const { companyId } = await requireTenant();
  const searchParams = request.nextUrl.searchParams;
  const table = await buildInventoryValuationTable(companyId);
  const company = await getCompanyExportHeader(companyId);
  return respondExport("excel", company, table, "تقييم-المخزون");
}
