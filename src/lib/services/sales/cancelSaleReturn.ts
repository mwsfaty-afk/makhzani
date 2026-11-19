import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { recordStockMovement } from "@/lib/services/inventory/stockMovement";
import { assertSubscriptionActive } from "@/lib/services/billing/subscriptionGuard";

const D = Prisma.Decimal;

/** إلغاء مرتجع مبيعات معتمد بعكس المخزون وقيود العميل/الخزينة. */
export async function cancelSaleReturn(companyId: number, returnId: number, userId: number) {
  await assertSubscriptionActive(companyId);
  return prisma.$transaction(
    async (tx) => {
      const saleReturn = await tx.saleReturn.findFirst({
        where: { id: returnId, companyId },
        include: { items: true, sale: true },
      });
      if (!saleReturn) throw new Error("المرتجع غير موجود");
      if (saleReturn.status !== "POSTED") throw new Error("لا يمكن إلغاء إلا مرتجع معتمد");

      const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
      const now = new Date();
      let totalAmount = new D(0);

      for (const row of saleReturn.items) {
        totalAmount = totalAmount.plus(row.total);
        const saleItem = await tx.saleItem.findUniqueOrThrow({ where: { id: row.saleItemId } });
        const item = await tx.item.findUniqueOrThrow({ where: { id: row.itemId } });
        const factor =
          saleItem.unitId === item.salesUnitId
            ? new D(item.salesUnitFactor)
            : saleItem.unitId === item.purchaseUnitId
              ? new D(item.purchaseUnitFactor)
              : new D(1);
        const baseQty = new D(row.qty).times(factor);

        await recordStockMovement(tx, {
          companyId,
          itemId: row.itemId,
          warehouseId: saleReturn.sale.warehouseId,
          movementDate: now,
          movementType: "SALE_RETURN",
          documentType: "sale_return",
          documentId: saleReturn.id,
          documentNo: saleReturn.docNo,
          userId,
          allowNegativeStock: company.allowNegativeStock,
          qtyOut: baseQty,
          reverseUnitCost: saleItem.costPerBaseUnit,
          notes: "إلغاء مرتجع بيع",
        });
      }

      const lastTxn = await tx.customerTransaction.findFirst({
        where: { companyId, customerId: saleReturn.sale.customerId },
        orderBy: { id: "desc" },
      });
      let running = lastTxn ? new D(lastTxn.balanceAfter) : new D(0);

      running = running.plus(totalAmount);
      await tx.customerTransaction.create({
        data: {
          companyId,
          customerId: saleReturn.sale.customerId,
          type: "sale_return_cancel",
          documentType: "sale_return",
          documentId: saleReturn.id,
          debit: totalAmount,
          credit: 0,
          balanceAfter: running,
          date: now,
        },
      });

      if (saleReturn.refundMethod === "cash") {
        running = running.minus(totalAmount);
        await tx.customerTransaction.create({
          data: {
            companyId,
            customerId: saleReturn.sale.customerId,
            type: "refund_reversal",
            documentType: "sale_return",
            documentId: saleReturn.id,
            debit: 0,
            credit: totalAmount,
            balanceAfter: running,
            date: now,
          },
        });

        const cashBox = await tx.cashBox.findFirst({ where: { companyId, isDefault: true } });
        if (cashBox) {
          await tx.cashTransaction.create({
            data: {
              companyId,
              cashBoxId: cashBox.id,
              type: "RECEIPT",
              amount: totalAmount,
              direction: "IN",
              date: now,
              documentType: "sale_return",
              documentId: saleReturn.id,
              relatedCustomerId: saleReturn.sale.customerId,
              userId,
              notes: `voided:${saleReturn.id} — عكس استرداد مرتجع بيع`,
            },
          });
        }
      }

      await tx.saleReturn.update({
        where: { id: saleReturn.id },
        data: { status: "CANCELLED" },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          userId,
          action: "cancel",
          module: "sale_returns",
          tableName: "sale_returns",
          recordId: saleReturn.id,
          newValue: { status: "CANCELLED" },
        },
      });
    },
    { timeout: 20000, maxWait: 10000 },
  );
}
