import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { recordStockMovement } from "@/lib/services/inventory/stockMovement";
import { assertSubscriptionActive } from "@/lib/services/billing/subscriptionGuard";

const D = Prisma.Decimal;

/** إلغاء مرتجع مشتريات معتمد بعكس المخزون وقيد المورد. */
export async function cancelPurchaseReturn(companyId: number, returnId: number, userId: number) {
  await assertSubscriptionActive(companyId);
  return prisma.$transaction(
    async (tx) => {
      const purchaseReturn = await tx.purchaseReturn.findFirst({
        where: { id: returnId, companyId },
        include: { items: true, purchase: true },
      });
      if (!purchaseReturn) throw new Error("المرتجع غير موجود");
      if (purchaseReturn.status !== "POSTED") throw new Error("لا يمكن إلغاء إلا مرتجع معتمد");

      const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
      const now = new Date();
      let totalAmount = new D(0);

      for (const row of purchaseReturn.items) {
        totalAmount = totalAmount.plus(row.total);
        const purchaseItem = await tx.purchaseItem.findUniqueOrThrow({ where: { id: row.purchaseItemId } });
        const item = await tx.item.findUniqueOrThrow({ where: { id: row.itemId } });
        const factor =
          purchaseItem.unitId === item.purchaseUnitId
            ? new D(item.purchaseUnitFactor)
            : purchaseItem.unitId === item.salesUnitId
              ? new D(item.salesUnitFactor)
              : new D(1);
        const baseQty = new D(row.qty).times(factor);

        // المرتجع كان OUT — الإلغاء يعيد الكمية IN بتكلفة سطر الشراء
        await recordStockMovement(tx, {
          companyId,
          itemId: row.itemId,
          warehouseId: purchaseReturn.purchase.warehouseId,
          movementDate: now,
          movementType: "PURCHASE_RETURN",
          documentType: "purchase_return",
          documentId: purchaseReturn.id,
          documentNo: purchaseReturn.docNo,
          userId,
          allowNegativeStock: company.allowNegativeStock,
          qtyIn: baseQty,
          unitCost: purchaseItem.costPerBaseUnit,
          notes: "إلغاء مرتجع شراء",
        });
      }

      const lastTxn = await tx.supplierTransaction.findFirst({
        where: { companyId, supplierId: purchaseReturn.purchase.supplierId },
        orderBy: { id: "desc" },
      });
      const running = (lastTxn ? new D(lastTxn.balanceAfter) : new D(0)).plus(totalAmount);

      await tx.supplierTransaction.create({
        data: {
          companyId,
          supplierId: purchaseReturn.purchase.supplierId,
          type: "purchase_return_cancel",
          documentType: "purchase_return",
          documentId: purchaseReturn.id,
          debit: 0,
          credit: totalAmount,
          balanceAfter: running,
          date: now,
        },
      });

      await tx.purchaseReturn.update({
        where: { id: purchaseReturn.id },
        data: { status: "CANCELLED" },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          userId,
          action: "cancel",
          module: "purchase_returns",
          tableName: "purchase_returns",
          recordId: purchaseReturn.id,
          newValue: { status: "CANCELLED" },
        },
      });
    },
    { timeout: 20000, maxWait: 10000 },
  );
}
