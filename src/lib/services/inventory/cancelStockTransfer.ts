import { prisma } from "@/lib/db/prisma";
import { recordStockMovement } from "@/lib/services/inventory/stockMovement";
import { assertSubscriptionActive } from "@/lib/services/billing/subscriptionGuard";
import { createStockTransfer, type CreateStockTransferLine } from "./createStockTransfer";

/**
 * إلغاء تحويل معتمد: عكس OUT/IN (إعادة الكمية للمصدر وخصمها من الوجهة).
 */
export async function cancelStockTransfer(companyId: number, transferId: number, userId: number) {
  await assertSubscriptionActive(companyId);
  return prisma.$transaction(
    async (tx) => {
      const transfer = await tx.stockTransfer.findFirst({
        where: { id: transferId, companyId },
        include: { items: true },
      });
      if (!transfer) throw new Error("التحويل غير موجود");
      if (transfer.status !== "POSTED") throw new Error("لا يمكن إلغاء إلا تحويل معتمد");

      const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
      const now = new Date();

      for (const line of transfer.items) {
        // خصم من الوجهة (عكس TRANSFER_IN)
        await recordStockMovement(tx, {
          companyId,
          itemId: line.itemId,
          warehouseId: transfer.toWarehouseId,
          movementDate: now,
          movementType: "TRANSFER_OUT",
          documentType: "transfer",
          documentId: transfer.id,
          documentNo: transfer.docNo,
          userId,
          allowNegativeStock: company.allowNegativeStock,
          qtyOut: line.qty,
          reverseUnitCost: line.unitCost,
          notes: "إلغاء تحويل — خصم من الوجهة",
        });

        // إعادة للمصدر (عكس TRANSFER_OUT)
        await recordStockMovement(tx, {
          companyId,
          itemId: line.itemId,
          warehouseId: transfer.fromWarehouseId,
          movementDate: now,
          movementType: "TRANSFER_IN",
          documentType: "transfer",
          documentId: transfer.id,
          documentNo: transfer.docNo,
          userId,
          allowNegativeStock: company.allowNegativeStock,
          qtyIn: line.qty,
          unitCost: line.unitCost,
          notes: "إلغاء تحويل — إعادة للمصدر",
        });
      }

      await tx.stockTransfer.update({
        where: { id: transfer.id },
        data: { status: "CANCELLED" },
      });

      await tx.auditLog.create({
        data: {
          companyId,
          userId,
          action: "cancel",
          module: "stock_transfers",
          tableName: "stock_transfers",
          recordId: transfer.id,
          newValue: { status: "CANCELLED" },
        },
      });
    },
    { timeout: 20000, maxWait: 10000 },
  );
}

export async function updateStockTransfer(input: {
  companyId: number;
  transferId: number;
  userId: number;
  fromWarehouseId: number;
  toWarehouseId: number;
  notes?: string;
  lines: CreateStockTransferLine[];
}) {
  await assertSubscriptionActive(input.companyId);
  const existing = await prisma.stockTransfer.findFirst({
    where: { id: input.transferId, companyId: input.companyId },
  });
  if (!existing) throw new Error("التحويل غير موجود");
  if (existing.status === "CANCELLED") throw new Error("لا يمكن تعديل تحويل ملغى");
  if (existing.status !== "POSTED") throw new Error("لا يمكن تعديل هذا التحويل");

  await cancelStockTransfer(input.companyId, input.transferId, input.userId);
  return createStockTransfer({
    companyId: input.companyId,
    userId: input.userId,
    fromWarehouseId: input.fromWarehouseId,
    toWarehouseId: input.toWarehouseId,
    notes: input.notes,
    lines: input.lines,
  });
}
