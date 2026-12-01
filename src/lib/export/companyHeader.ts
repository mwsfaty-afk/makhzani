import { prisma } from "@/lib/db/prisma";
import type { CompanyExportHeader } from "./types";

export async function getCompanyExportHeader(companyId: number): Promise<CompanyExportHeader> {
  const company = await prisma.company.findUniqueOrThrow({
    where: { id: companyId },
    select: { name: true, phone: true, email: true, currencySymbol: true },
  });
  return company;
}
