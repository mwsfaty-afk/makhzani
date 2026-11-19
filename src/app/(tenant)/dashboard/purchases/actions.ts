"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireTenant } from "@/lib/auth/session";
import { checkPermission } from "@/lib/auth/permissions";
import { toUserErrorMessage } from "@/lib/errors";
import { createPurchase, type CreatePurchaseLine } from "@/lib/services/purchases/createPurchase";
import { postPurchase } from "@/lib/services/purchases/postPurchase";
import { cancelPurchase } from "@/lib/services/purchases/cancelPurchase";
import { updatePurchase, deleteOrCancelPurchase } from "@/lib/services/purchases/updatePurchase";
import { cancelPurchaseReturn } from "@/lib/services/purchases/cancelPurchaseReturn";

const lineSchema = z.object({
  itemId: z.number().int().positive(),
  unitId: z.number().int().positive(),
  qty: z.number().positive(),
  unitPrice: z.number().min(0),
  discount: z.number().min(0).optional(),
  taxRate: z.number().min(0).optional(),
});

const schema = z.object({
  supplierId: z.coerce.number().int().positive("اختر المورد"),
  warehouseId: z.coerce.number().int().positive("اختر المخزن"),
  date: z.string().min(1),
  paymentMethod: z.string().optional(),
  paidAmount: z.coerce.number().min(0).optional(),
  notes: z.string().optional(),
  linesJson: z.string(),
});

export async function createPurchaseAction(formData: FormData) {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "purchases.create");
  if (denied) return denied;
  const { companyId, userId } = ctx;

  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  let lines: CreatePurchaseLine[];
  try {
    lines = z.array(lineSchema).min(1, "أضف صنفًا واحدًا على الأقل").parse(JSON.parse(parsed.data.linesJson));
  } catch {
    return { error: "بيانات أصناف الفاتورة غير صحيحة" };
  }

  let purchaseId: number;
  try {
    const purchase = await createPurchase({
      companyId,
      userId,
      supplierId: parsed.data.supplierId,
      warehouseId: parsed.data.warehouseId,
      date: new Date(parsed.data.date),
      paymentMethod: parsed.data.paymentMethod,
      paidAmount: parsed.data.paidAmount,
      notes: parsed.data.notes,
      lines,
    });
    purchaseId = purchase.id;
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء حفظ الفاتورة") };
  }

  revalidatePath("/dashboard/purchases");
  redirect(`/dashboard/purchases/${purchaseId}`);
}

export async function postPurchaseAction(purchaseId: number): Promise<{ error?: string; success?: boolean }> {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "purchases.approve");
  if (denied) return denied;
  const { companyId, userId } = ctx;
  try {
    await postPurchase(companyId, purchaseId, userId);
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء اعتماد الفاتورة") };
  }
  revalidatePath(`/dashboard/purchases/${purchaseId}`);
  revalidatePath("/dashboard/purchases");
  revalidatePath("/dashboard/inventory/stock");
  return { success: true };
}

export async function cancelPurchaseAction(purchaseId: number): Promise<{ error?: string; success?: boolean }> {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "purchases.cancel");
  if (denied) return denied;
  const { companyId, userId } = ctx;
  try {
    await cancelPurchase(companyId, purchaseId, userId);
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء إلغاء الفاتورة") };
  }
  revalidatePath(`/dashboard/purchases/${purchaseId}`);
  revalidatePath("/dashboard/purchases");
  revalidatePath("/dashboard/inventory/stock");
  return { success: true };
}

export async function updatePurchaseAction(purchaseId: number, formData: FormData) {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "purchases.edit");
  if (denied) return denied;
  const { companyId, userId } = ctx;

  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  let lines: CreatePurchaseLine[];
  try {
    lines = z.array(lineSchema).min(1).parse(JSON.parse(parsed.data.linesJson));
  } catch {
    return { error: "بيانات أصناف الفاتورة غير صحيحة" };
  }

  let resultId = purchaseId;
  try {
    const updated = await updatePurchase({
      companyId,
      purchaseId,
      userId,
      supplierId: parsed.data.supplierId,
      warehouseId: parsed.data.warehouseId,
      date: new Date(parsed.data.date),
      paymentMethod: parsed.data.paymentMethod,
      paidAmount: parsed.data.paidAmount,
      notes: parsed.data.notes,
      lines,
    });
    resultId = updated.id;
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء تعديل الفاتورة") };
  }

  revalidatePath("/dashboard/purchases");
  revalidatePath(`/dashboard/purchases/${purchaseId}`);
  revalidatePath(`/dashboard/purchases/${resultId}`);
  revalidatePath("/dashboard/inventory/stock");
  redirect(`/dashboard/purchases/${resultId}`);
}

export async function deleteOrCancelPurchaseAction(purchaseId: number): Promise<{ error?: string; success?: boolean }> {
  const ctx = await requireTenant();
  const purchase = await ctx.db.purchase.findFirst({ where: { id: purchaseId } });
  if (!purchase) return { error: "الفاتورة غير موجودة" };
  const perm = purchase.status === "DRAFT" ? "purchases.delete" : "purchases.cancel";
  const denied = await checkPermission(ctx, perm);
  if (denied) return denied;

  try {
    await deleteOrCancelPurchase(ctx.companyId, purchaseId, ctx.userId);
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء حذف/إلغاء الفاتورة") };
  }
  revalidatePath("/dashboard/purchases");
  revalidatePath("/dashboard/inventory/stock");
  if (purchase.status === "DRAFT") redirect("/dashboard/purchases");
  revalidatePath(`/dashboard/purchases/${purchaseId}`);
  return { success: true };
}

export async function cancelPurchaseReturnAction(returnId: number): Promise<{ error?: string; success?: boolean }> {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "purchase_returns.cancel");
  if (denied) return denied;
  try {
    await cancelPurchaseReturn(ctx.companyId, returnId, ctx.userId);
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء إلغاء المرتجع") };
  }
  revalidatePath("/dashboard/purchases");
  revalidatePath("/dashboard/inventory/stock");
  return { success: true };
}
