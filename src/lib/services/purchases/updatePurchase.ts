import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { assertSubscriptionActive } from "@/lib/services/billing/subscriptionGuard";
import { createPurchase, type CreatePurchaseLine } from "./createPurchase";
import { postPurchase } from "./postPurchase";
import { cancelPurchase } from "./cancelPurchase";
import { deletePurchaseDraft } from "./deletePurchaseDraft";

const D = Prisma.Decimal;

export type UpdatePurchaseInput = {
  companyId: number;
  purchaseId: number;
  userId: number;
  supplierId: number;
  warehouseId: number;
  date: Date;
  paymentMethod?: string;
  paidAmount?: number;
  notes?: string;
  lines: CreatePurchaseLine[];
};

export async function updatePurchase(input: UpdatePurchaseInput) {
  await assertSubscriptionActive(input.companyId);
  if (input.lines.length === 0) throw new Error("يجب إضافة صنف واحد على الأقل");

  const purchase = await prisma.purchase.findFirst({
    where: { id: input.purchaseId, companyId: input.companyId },
    include: { purchaseReturns: { select: { status: true } } },
  });
  if (!purchase) throw new Error("الفاتورة غير موجودة");
  if (purchase.status === "CANCELLED") throw new Error("لا يمكن تعديل فاتورة ملغاة");
  if (purchase.purchaseReturns.some((r) => r.status === "POSTED")) {
    throw new Error("لا يمكن تعديل فاتورة عليها مرتجعات معتمدة — ألغِ المرتجعات أولًا");
  }

  if (purchase.status === "DRAFT") {
    return updatePurchaseDraftOnly(input);
  }

  await cancelPurchase(input.companyId, input.purchaseId, input.userId);
  const created = await createPurchase({
    companyId: input.companyId,
    userId: input.userId,
    supplierId: input.supplierId,
    warehouseId: input.warehouseId,
    date: input.date,
    paymentMethod: input.paymentMethod,
    paidAmount: input.paidAmount,
    notes: input.notes,
    lines: input.lines,
  });
  await postPurchase(input.companyId, created.id, input.userId);
  return created;
}

async function updatePurchaseDraftOnly(input: UpdatePurchaseInput) {
  const items = await prisma.item.findMany({
    where: { id: { in: input.lines.map((l) => l.itemId) }, companyId: input.companyId },
  });
  const itemById = new Map(items.map((i) => [i.id, i]));

  let subtotal = new D(0);
  let discountTotal = new D(0);
  let taxTotal = new D(0);

  const lineRows = input.lines.map((line) => {
    const item = itemById.get(line.itemId);
    if (!item) throw new Error("صنف غير صحيح");
    const factor =
      line.unitId === item.purchaseUnitId
        ? new D(item.purchaseUnitFactor)
        : line.unitId === item.salesUnitId
          ? new D(item.salesUnitFactor)
          : new D(1);
    const qty = new D(line.qty);
    const unitPrice = new D(line.unitPrice);
    const discount = new D(line.discount ?? 0);
    const lineSubtotal = qty.times(unitPrice);
    const taxAmount = lineSubtotal.minus(discount).times(new D(line.taxRate ?? 0)).div(100);
    const total = lineSubtotal.minus(discount).plus(taxAmount);
    const baseQty = qty.times(factor);
    const costPerBaseUnit = baseQty.isZero() ? new D(0) : lineSubtotal.minus(discount).div(baseQty);
    subtotal = subtotal.plus(lineSubtotal);
    discountTotal = discountTotal.plus(discount);
    taxTotal = taxTotal.plus(taxAmount);
    return { itemId: line.itemId, unitId: line.unitId, qty, unitPrice, discount, tax: taxAmount, total, costPerBaseUnit };
  });

  const grandTotal = subtotal.minus(discountTotal).plus(taxTotal);
  const paidAmount = new D(input.paidAmount ?? 0);

  return prisma.$transaction(async (tx) => {
    await tx.purchaseItem.deleteMany({ where: { purchaseId: input.purchaseId } });
    return tx.purchase.update({
      where: { id: input.purchaseId },
      data: {
        supplierId: input.supplierId,
        warehouseId: input.warehouseId,
        date: input.date,
        paymentMethod: input.paymentMethod,
        notes: input.notes,
        subtotal,
        discountTotal,
        taxTotal,
        grandTotal,
        paidAmount,
        remainingAmount: grandTotal.minus(paidAmount),
        items: { create: lineRows },
      },
    });
  });
}

export async function deleteOrCancelPurchase(companyId: number, purchaseId: number, userId: number) {
  const purchase = await prisma.purchase.findFirst({
    where: { id: purchaseId, companyId },
    include: { purchaseReturns: { select: { status: true } } },
  });
  if (!purchase) throw new Error("الفاتورة غير موجودة");
  if (purchase.status === "CANCELLED") throw new Error("الفاتورة ملغاة بالفعل");
  if (purchase.purchaseReturns.some((r) => r.status === "POSTED")) {
    throw new Error("لا يمكن حذف/إلغاء فاتورة عليها مرتجعات معتمدة");
  }
  if (purchase.status === "DRAFT") {
    await deletePurchaseDraft(companyId, purchaseId);
    return { mode: "deleted" as const };
  }
  await cancelPurchase(companyId, purchaseId, userId);
  return { mode: "cancelled" as const };
}
