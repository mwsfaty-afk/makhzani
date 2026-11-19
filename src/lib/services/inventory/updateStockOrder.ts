import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { assertSubscriptionActive } from "@/lib/services/billing/subscriptionGuard";
import { IN_REASONS, OUT_REASONS } from "@/lib/services/inventory/adjustmentReasons";
import { createStockOrder, type CreateStockOrderLine } from "./createStockOrder";
import { postStockOrder } from "./postStockOrder";
import { cancelStockOrder } from "./cancelStockOrder";
import { deleteStockOrderDraft } from "./deleteStockOrderDraft";

const D = Prisma.Decimal;

export type UpdateStockOrderInput = {
  companyId: number;
  orderId: number;
  userId: number;
  warehouseId: number;
  direction: "IN" | "OUT";
  reason: string;
  date: Date;
  notes?: string;
  lines: CreateStockOrderLine[];
};

export async function updateStockOrder(input: UpdateStockOrderInput) {
  await assertSubscriptionActive(input.companyId);
  if (input.lines.length === 0) throw new Error("يجب إضافة صنف واحد على الأقل");

  const order = await prisma.stockAdjustment.findFirst({
    where: { id: input.orderId, companyId: input.companyId },
  });
  if (!order) throw new Error("الأمر غير موجود");
  if (order.status === "CANCELLED") throw new Error("لا يمكن تعديل أمر ملغى");

  if (order.status === "DRAFT") {
    return updateStockOrderDraftOnly(input);
  }

  await cancelStockOrder(input.companyId, input.orderId, input.userId);
  const created = await createStockOrder({
    companyId: input.companyId,
    userId: input.userId,
    warehouseId: input.warehouseId,
    direction: input.direction,
    reason: input.reason,
    date: input.date,
    notes: input.notes,
    lines: input.lines,
  });
  await postStockOrder(input.companyId, created.id, input.userId);
  return created;
}

async function updateStockOrderDraftOnly(input: UpdateStockOrderInput) {
  const validReasons = input.direction === "IN" ? IN_REASONS : OUT_REASONS;
  if (!validReasons.includes(input.reason as never)) throw new Error("سبب غير صحيح");
  if (input.direction === "IN" && input.lines.some((l) => l.unitCost === undefined)) {
    throw new Error("تكلفة الوحدة مطلوبة لكل الأصناف عند التوريد");
  }

  const items = await prisma.item.findMany({
    where: { id: { in: input.lines.map((l) => l.itemId) }, companyId: input.companyId },
  });
  const itemIds = new Set(items.map((i) => i.id));
  for (const line of input.lines) {
    if (!itemIds.has(line.itemId)) throw new Error("صنف غير صحيح");
    if (line.qty <= 0) throw new Error("الكمية يجب أن تكون أكبر من صفر");
  }

  return prisma.$transaction(async (tx) => {
    await tx.stockAdjustmentItem.deleteMany({ where: { stockAdjustmentId: input.orderId } });
    return tx.stockAdjustment.update({
      where: { id: input.orderId },
      data: {
        warehouseId: input.warehouseId,
        direction: input.direction,
        reason: input.reason,
        date: input.date,
        notes: input.notes,
        items: {
          create: input.lines.map((line) => ({
            itemId: line.itemId,
            qty: new D(line.qty),
            unitCost: input.direction === "IN" ? new D(line.unitCost!) : new D(0),
            expiryDate: input.direction === "IN" ? line.expiryDate : undefined,
          })),
        },
      },
    });
  });
}

export async function deleteOrCancelStockOrder(companyId: number, orderId: number, userId: number) {
  const order = await prisma.stockAdjustment.findFirst({ where: { id: orderId, companyId } });
  if (!order) throw new Error("الأمر غير موجود");
  if (order.status === "CANCELLED") throw new Error("الأمر ملغى بالفعل");
  if (order.status === "DRAFT") {
    await deleteStockOrderDraft(companyId, orderId);
    return { mode: "deleted" as const };
  }
  await cancelStockOrder(companyId, orderId, userId);
  return { mode: "cancelled" as const };
}
