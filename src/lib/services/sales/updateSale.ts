import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { assertSubscriptionActive } from "@/lib/services/billing/subscriptionGuard";
import { createSale, type CreateSaleLine } from "./createSale";
import { postSale } from "./postSale";
import { cancelSale } from "./cancelSale";
import { deleteSaleDraft } from "./deleteSaleDraft";

const D = Prisma.Decimal;

export type UpdateSaleInput = {
  companyId: number;
  saleId: number;
  userId: number;
  customerId: number;
  warehouseId: number;
  date: Date;
  paymentMethod?: string;
  paidAmount?: number;
  notes?: string;
  lines: CreateSaleLine[];
};

/**
 * تعديل فاتورة بيع:
 * - مسودة: استبدال الحقول والبنود مباشرة.
 * - معتمدة: إلغاء (عكس الأثر) ثم إنشاء فاتورة جديدة بنفس البيانات المحدَّثة واعتمادها.
 *   رقم المستند يتغيّر (مستند جديد) مع بقاء الملغى في السجل للتدقيق.
 */
export async function updateSale(input: UpdateSaleInput) {
  await assertSubscriptionActive(input.companyId);
  if (input.lines.length === 0) throw new Error("يجب إضافة صنف واحد على الأقل");

  const sale = await prisma.sale.findFirst({
    where: { id: input.saleId, companyId: input.companyId },
    include: { saleReturns: { select: { id: true, status: true } } },
  });
  if (!sale) throw new Error("الفاتورة غير موجودة");
  if (sale.status === "CANCELLED") throw new Error("لا يمكن تعديل فاتورة ملغاة");
  if (sale.saleReturns.some((r) => r.status === "POSTED")) {
    throw new Error("لا يمكن تعديل فاتورة عليها مرتجعات معتمدة — ألغِ المرتجعات أولًا");
  }

  if (sale.status === "DRAFT") {
    return updateSaleDraftOnly(input);
  }

  // POSTED: cancel then recreate + post
  await cancelSale(input.companyId, input.saleId, input.userId);
  const created = await createSale({
    companyId: input.companyId,
    userId: input.userId,
    customerId: input.customerId,
    warehouseId: input.warehouseId,
    date: input.date,
    paymentMethod: input.paymentMethod,
    paidAmount: input.paidAmount,
    notes: input.notes,
    lines: input.lines,
  });
  await postSale(input.companyId, created.id, input.userId);
  return created;
}

async function updateSaleDraftOnly(input: UpdateSaleInput) {
  const items = await prisma.item.findMany({
    where: { id: { in: input.lines.map((l) => l.itemId) }, companyId: input.companyId },
  });
  const itemById = new Map(items.map((i) => [i.id, i]));

  let subtotal = new D(0);
  let discountTotal = new D(0);
  let taxTotal = new D(0);

  const lineRows = input.lines.map((line) => {
    if (!itemById.has(line.itemId)) throw new Error("صنف غير صحيح");
    const qty = new D(line.qty);
    const unitPrice = new D(line.unitPrice);
    const discount = new D(line.discount ?? 0);
    const lineSubtotal = qty.times(unitPrice);
    const taxAmount = lineSubtotal.minus(discount).times(new D(line.taxRate ?? 0)).div(100);
    const total = lineSubtotal.minus(discount).plus(taxAmount);
    subtotal = subtotal.plus(lineSubtotal);
    discountTotal = discountTotal.plus(discount);
    taxTotal = taxTotal.plus(taxAmount);
    return {
      itemId: line.itemId,
      unitId: line.unitId,
      qty,
      unitPrice,
      discount,
      tax: taxAmount,
      total,
      costPerBaseUnit: new D(0),
      totalCost: new D(0),
      profit: new D(0),
    };
  });

  const grandTotal = subtotal.minus(discountTotal).plus(taxTotal);
  const paidAmount = new D(input.paidAmount ?? 0);

  return prisma.$transaction(async (tx) => {
    await tx.saleItem.deleteMany({ where: { saleId: input.saleId } });
    return tx.sale.update({
      where: { id: input.saleId },
      data: {
        customerId: input.customerId,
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

/** حذف فاتورة: مسودة = حذف صلب، معتمدة = إلغاء بعكس الأثر. */
export async function deleteOrCancelSale(companyId: number, saleId: number, userId: number) {
  const sale = await prisma.sale.findFirst({
    where: { id: saleId, companyId },
    include: { saleReturns: { select: { status: true } } },
  });
  if (!sale) throw new Error("الفاتورة غير موجودة");
  if (sale.status === "CANCELLED") throw new Error("الفاتورة ملغاة بالفعل");
  if (sale.saleReturns.some((r) => r.status === "POSTED")) {
    throw new Error("لا يمكن حذف/إلغاء فاتورة عليها مرتجعات معتمدة");
  }
  if (sale.status === "DRAFT") {
    await deleteSaleDraft(companyId, saleId);
    return { mode: "deleted" as const };
  }
  await cancelSale(companyId, saleId, userId);
  return { mode: "cancelled" as const };
}
