import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { assertSubscriptionActive } from "@/lib/services/billing/subscriptionGuard";

const D = Prisma.Decimal;

const VOID_PREFIX = "voided:";

/**
 * إلغاء قيد خزينة مستقل بإنشاء قيد عكسي معاكس الاتجاه، وتعليم الأصل في notes.
 * القيود المرتبطة بفواتير تُلغى عبر إلغاء الفاتورة نفسها — هنا للمستقل فقط.
 */
export async function voidCashTransaction(companyId: number, transactionId: number, userId: number) {
  await assertSubscriptionActive(companyId);

  return prisma.$transaction(async (tx) => {
    const original = await tx.cashTransaction.findFirst({
      where: { id: transactionId, companyId },
    });
    if (!original) throw new Error("القيد غير موجود");
    if (original.notes?.startsWith(VOID_PREFIX) || original.notes?.includes(`void-of:${transactionId}`)) {
      throw new Error("هذا القيد ملغى أو هو قيد إلغاء");
    }
    if (original.documentType && ["sale", "purchase", "sale_return", "purchase_return"].includes(original.documentType)) {
      throw new Error("ألغِ المستند الأصلي (فاتورة/مرتجع) بدل إلغاء قيد الخزينة المرتبط به");
    }

    const alreadyVoided = await tx.cashTransaction.findFirst({
      where: {
        companyId,
        notes: { contains: `void-of:${transactionId}` },
      },
    });
    if (alreadyVoided) throw new Error("تم إلغاء هذا القيد مسبقًا");

    const reverseDirection = original.direction === "IN" ? "OUT" : "IN";
    const reverseType =
      original.type === "RECEIPT"
        ? "PAYMENT"
        : original.type === "PAYMENT"
          ? "RECEIPT"
          : original.type;

    const voidTxn = await tx.cashTransaction.create({
      data: {
        companyId,
        cashBoxId: original.cashBoxId,
        type: reverseType,
        amount: original.amount,
        direction: reverseDirection,
        date: new Date(),
        documentType: original.documentType,
        documentId: original.documentId,
        relatedCustomerId: original.relatedCustomerId,
        relatedSupplierId: original.relatedSupplierId,
        userId,
        notes: `void-of:${transactionId} — عكس قيد خزينة`,
      },
    });

    await tx.cashTransaction.update({
      where: { id: original.id },
      data: {
        notes: `${VOID_PREFIX}${voidTxn.id}${original.notes ? ` | ${original.notes}` : ""}`,
      },
    });

    await tx.auditLog.create({
      data: {
        companyId,
        userId,
        action: "cancel",
        module: "cash",
        tableName: "cash_transactions",
        recordId: original.id,
        newValue: { voidTransactionId: voidTxn.id, amount: new D(original.amount).toString() },
      },
    });

    return voidTxn;
  });
}

export function isCashTransactionVoided(notes: string | null | undefined): boolean {
  return Boolean(notes?.startsWith(VOID_PREFIX));
}
