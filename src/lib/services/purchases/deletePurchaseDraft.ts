import { prisma } from "@/lib/db/prisma";

/** حذف فاتورة شراء مسودة فقط — بلا أثر مخزون/حسابات. */
export async function deletePurchaseDraft(companyId: number, purchaseId: number) {
  const purchase = await prisma.purchase.findFirst({ where: { id: purchaseId, companyId } });
  if (!purchase) throw new Error("الفاتورة غير موجودة");
  if (purchase.status !== "DRAFT") throw new Error("لا يمكن حذف إلا فاتورة مسودة");

  await prisma.$transaction([
    prisma.purchaseItem.deleteMany({ where: { purchaseId } }),
    prisma.purchase.delete({ where: { id: purchaseId } }),
  ]);
}
