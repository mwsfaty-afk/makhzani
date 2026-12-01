import { requireTenant } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { getCompanyExportHeader } from "@/lib/export/companyHeader";
import { buildExcelBuffer, excelResponse } from "@/lib/export/excelWorkbook";
import type { ExportTable } from "@/lib/export/types";

const TYPE_LABELS: Record<string, string> = {
  sale: "فاتورة بيع",
  sale_return: "مرتجع بيع",
  sale_cancel: "إلغاء فاتورة بيع",
  collection: "تحصيل",
  collection_reversal: "عكس تحصيل",
  refund: "استرداد",
  opening_balance: "رصيد افتتاحي",
};

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { companyId } = await requireTenant();
  const { id } = await context.params;
  const customerId = Number(id);

  const customer = await prisma.customer.findFirst({ where: { id: customerId, companyId } });
  if (!customer) return new Response("غير موجود", { status: 404 });

  const transactions = await prisma.customerTransaction.findMany({
    where: { companyId, customerId },
    orderBy: { id: "asc" },
  });
  const currentBalance =
    transactions.length > 0 ? transactions[transactions.length - 1].balanceAfter : customer.openingBalance;

  const company = await getCompanyExportHeader(companyId);
  const table: ExportTable = {
    title: "كشف حساب عميل",
    subtitle: `${customer.name} (${customer.code})`,
    meta: [
      { label: "الهاتف", value: customer.phone ?? "—" },
      { label: "الرصيد الحالي", value: currentBalance.toString() },
      ...(Number(customer.creditLimit) > 0
        ? [{ label: "حد الائتمان", value: customer.creditLimit.toString() }]
        : []),
    ],
    columns: [
      { key: "date", header: "التاريخ", width: 14 },
      { key: "type", header: "النوع", width: 18 },
      { key: "debit", header: "مدين", width: 14, align: "center" },
      { key: "credit", header: "دائن", width: 14, align: "center" },
      { key: "balance", header: "الرصيد بعدها", width: 16, align: "center" },
      { key: "notes", header: "ملاحظات", width: 24 },
    ],
    rows: transactions.map((t) => ({
      date: t.date.toLocaleDateString("ar-EG"),
      type: TYPE_LABELS[t.type] ?? t.type,
      debit: Number(t.debit) ? t.debit.toString() : "—",
      credit: Number(t.credit) ? t.credit.toString() : "—",
      balance: t.balanceAfter.toString(),
      notes: t.notes ?? "",
    })),
    summary: [{ label: "الرصيد الختامي (مديونية العميل)", value: currentBalance.toString() }],
    footerNote: `عدد الحركات: ${transactions.length}`,
  };

  const buffer = await buildExcelBuffer(company, table);
  return excelResponse(`كشف-حساب-${customer.code}.xlsx`, buffer);
}
