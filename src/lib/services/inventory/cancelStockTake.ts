import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { recordStockMovement } from "@/lib/services/inventory/stockMovement";
import { assertSubscriptionActive } from "@/lib/services/billing/subscriptionGuard";
import { deleteStockTakeDraft } from "./deleteStockTakeDraft";

const D = Prisma.Decimal;

/**
 * إلغاء جرد معتمد: يعكس فروق الجرد التي أُنشئت عند الاعتماد
 * (ما زاد يُخصم، وما نقص يُعاد).
 */
export async function cancelStockTake(companyId: number, stockTakeId: number, userId: number) {
  await assertSubscriptionActive(companyId);
  return prisma.$transaction(
    async (tx) => {
      const stockTake = await tx.stockTake.findFirst({
        where: { id: stockTakeId, companyId },
        include: { items: true },
      });
      if (!stockTake) throw new Error("الجرد غير موجود");
      if (stockTake.status !== "POSTED") throw new Error("لا يمكن إلغاء إلا جرد معتمد");

      const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
      const now = new Date();

      for (const line of stockTake.items) {
        const diff = new D(line.actualQty).minus(line.bookQty);
        if (diff.isZero()) continue;

        if (diff.greaterThan(0)) {
          // كان زيادة → نخصمها مع reverseUnitCost
          await recordStockMovement(tx, {
            companyId,
            itemId: line.itemId,
            warehouseId: stockTake.warehouseId,
            movementDate: now,
            movementType: "STOCK_ADJUSTMENT_OUT",
            documentType: "stock_take",
            documentId: stockTake.id,
            documentNo: stockTake.docNo,
            userId,
            allowNegativeStock: company.allowNegativeStock,
            qtyOut: diff,
            reverseUnitCost: line.unitCost,
            notes: "إلغاء جرد — عكس الزيادة",
          });
        } else {
          // كان نقص → نعيد الكمية
          await recordStockMovement(tx, {
            companyId,
            itemId: line.itemId,
            warehouseId: stockTake.warehouseId,
            movementDate: now,
            movementType: "STOCK_ADJUSTMENT_IN",
            documentType: "stock_take",
            documentId: stockTake.id,
            documentNo: stockTake.docNo,
            userId,
            allowNegativeStock: company.allowNegativeStock,
            qtyIn: diff.abs(),
            unitCost: line.unitCost,
            notes: "إلغاء جرد — عكس النقص",
          });
        }
      }

      await tx.stockTake.update({
        where: { id: stockTake.id },
        data: { status: "CANCELLED" },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          userId,
          action: "cancel",
          module: "stock_take",
          tableName: "stock_takes",
          recordId: stockTake.id,
          newValue: { status: "CANCELLED" },
        },
      });
    },
    { timeout: 20000, maxWait: 10000 },
  );
}

export async function deleteOrCancelStockTake(companyId: number, stockTakeId: number, userId: number) {
  const take = await prisma.stockTake.findFirst({ where: { id: stockTakeId, companyId } });
  if (!take) throw new Error("الجرد غير موجود");
  if (take.status === "CANCELLED") throw new Error("الجرد ملغى بالفعل");
  if (take.status === "DRAFT") {
    await deleteStockTakeDraft(companyId, stockTakeId);
    return { mode: "deleted" as const };
  }
  await cancelStockTake(companyId, stockTakeId, userId);
  return { mode: "cancelled" as const };
}
