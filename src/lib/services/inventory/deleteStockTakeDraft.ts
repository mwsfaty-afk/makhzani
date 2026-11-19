import { prisma } from "@/lib/db/prisma";

/** حذف جرد مسودة — بلا أثر مخزون. */
export async function deleteStockTakeDraft(companyId: number, stockTakeId: number) {
  const take = await prisma.stockTake.findFirst({ where: { id: stockTakeId, companyId } });
  if (!take) throw new Error("الجرد غير موجود");
  if (take.status !== "DRAFT") throw new Error("لا يمكن حذف إلا جرد مسودة");

  await prisma.$transaction([
    prisma.stockTakeItem.deleteMany({ where: { stockTakeId } }),
    prisma.stockTake.delete({ where: { id: stockTakeId } }),
  ]);
}
