import { prisma } from "@/lib/db/prisma";

/** حذف فاتورة بيع مسودة فقط — بلا أثر مخزون/حسابات. */
export async function deleteSaleDraft(companyId: number, saleId: number) {
  const sale = await prisma.sale.findFirst({ where: { id: saleId, companyId } });
  if (!sale) throw new Error("الفاتورة غير موجودة");
  if (sale.status !== "DRAFT") throw new Error("لا يمكن حذف إلا فاتورة مسودة");

  await prisma.$transaction([
    prisma.saleItem.deleteMany({ where: { saleId } }),
    prisma.sale.delete({ where: { id: saleId } }),
  ]);
}
