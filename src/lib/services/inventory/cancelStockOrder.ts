import { prisma } from "@/lib/db/prisma";
import { recordStockMovement } from "@/lib/services/inventory/stockMovement";
import { assertSubscriptionActive } from "@/lib/services/billing/subscriptionGuard";
import { movementTypeForAdjustment } from "@/lib/services/inventory/adjustmentReasons";

/**
 * إلغاء أمر توريد/صرف معتمد: عكس حركات المخزون ثم status=CANCELLED.
 * توريد (IN) يُعكس بـ OUT مع reverseUnitCost؛ صرف (OUT) يُعكس بـ IN بنفس التكلفة المسجَّلة.
 */
export async function cancelStockOrder(companyId: number, orderId: number, userId: number) {
  await assertSubscriptionActive(companyId);
  return prisma.$transaction(
    async (tx) => {
      const order = await tx.stockAdjustment.findFirst({
        where: { id: orderId, companyId },
        include: { items: true },
      });
      if (!order) throw new Error("الأمر غير موجود");
      if (order.status !== "POSTED") throw new Error("لا يمكن إلغاء إلا أمر معتمد");

      const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
      const direction = order.direction as "IN" | "OUT";
      const movementType = movementTypeForAdjustment(direction, order.reason);
      const now = new Date();
      const documentType = direction === "IN" ? "stock_in" : "stock_out";

      for (const line of order.items) {
        if (direction === "IN") {
          await recordStockMovement(tx, {
            companyId,
            itemId: line.itemId,
            warehouseId: order.warehouseId,
            movementDate: now,
            movementType,
            documentType,
            documentId: order.id,
            documentNo: order.docNo,
            userId,
            allowNegativeStock: company.allowNegativeStock,
            qtyOut: line.qty,
            reverseUnitCost: line.unitCost,
            notes: "إلغاء أمر توريد",
          });
        } else {
          // تكلفة الصرف الأصلية قد تكون 0 في بند الأمر — نأخذها من حركة المخزون وقت الاعتماد
          const originalMovement = await tx.stockMovement.findFirst({
            where: {
              companyId,
              documentType,
              documentId: order.id,
              itemId: line.itemId,
              qtyOut: { gt: 0 },
            },
            orderBy: { id: "asc" },
          });
          const unitCost = originalMovement?.unitCost ?? line.unitCost;
          await recordStockMovement(tx, {
            companyId,
            itemId: line.itemId,
            warehouseId: order.warehouseId,
            movementDate: now,
            movementType,
            documentType,
            documentId: order.id,
            documentNo: order.docNo,
            userId,
            allowNegativeStock: company.allowNegativeStock,
            qtyIn: line.qty,
            unitCost,
            notes: "إلغاء أمر صرف",
          });
        }
      }

      await tx.stockAdjustment.update({
        where: { id: order.id },
        data: { status: "CANCELLED" },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          userId,
          action: "cancel",
          module: "stock",
          tableName: "stock_adjustments",
          recordId: order.id,
          newValue: { status: "CANCELLED" },
        },
      });
    },
    { timeout: 20000, maxWait: 10000 },
  );
}
