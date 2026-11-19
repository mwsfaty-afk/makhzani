"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireTenant } from "@/lib/auth/session";
import { checkPermission } from "@/lib/auth/permissions";
import { toUserErrorMessage } from "@/lib/errors";
import { createSale, type CreateSaleLine } from "@/lib/services/sales/createSale";
import { postSale } from "@/lib/services/sales/postSale";
import { cancelSale } from "@/lib/services/sales/cancelSale";
import { updateSale, deleteOrCancelSale } from "@/lib/services/sales/updateSale";
import { cancelSaleReturn } from "@/lib/services/sales/cancelSaleReturn";

const lineSchema = z.object({
  itemId: z.number().int().positive(),
  unitId: z.number().int().positive(),
  qty: z.number().positive(),
  unitPrice: z.number().min(0),
  discount: z.number().min(0).optional(),
  taxRate: z.number().min(0).optional(),
});

const schema = z.object({
  customerId: z.coerce.number().int().positive("اختر العميل"),
  warehouseId: z.coerce.number().int().positive("اختر المخزن"),
  date: z.string().min(1),
  paymentMethod: z.string().optional(),
  paidAmount: z.coerce.number().min(0).optional(),
  notes: z.string().optional(),
  linesJson: z.string(),
});

export async function createSaleAction(formData: FormData) {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "sales.create");
  if (denied) return denied;
  const { companyId, userId } = ctx;

  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  let lines: CreateSaleLine[];
  try {
    lines = z.array(lineSchema).min(1, "أضف صنفًا واحدًا على الأقل").parse(JSON.parse(parsed.data.linesJson));
  } catch {
    return { error: "بيانات أصناف الفاتورة غير صحيحة" };
  }

  let saleId: number;
  try {
    const sale = await createSale({
      companyId,
      userId,
      customerId: parsed.data.customerId,
      warehouseId: parsed.data.warehouseId,
      date: new Date(parsed.data.date),
      paymentMethod: parsed.data.paymentMethod,
      paidAmount: parsed.data.paidAmount,
      notes: parsed.data.notes,
      lines,
    });
    saleId = sale.id;
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء حفظ الفاتورة") };
  }

  revalidatePath("/dashboard/sales");
  redirect(`/dashboard/sales/${saleId}`);
}

export async function postSaleAction(saleId: number): Promise<{ error?: string; success?: boolean }> {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "sales.approve");
  if (denied) return denied;
  const { companyId, userId } = ctx;
  try {
    await postSale(companyId, saleId, userId);
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء اعتماد الفاتورة") };
  }
  revalidatePath(`/dashboard/sales/${saleId}`);
  revalidatePath("/dashboard/sales");
  revalidatePath("/dashboard/inventory/stock");
  return { success: true };
}

export async function cancelSaleAction(saleId: number): Promise<{ error?: string; success?: boolean }> {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "sales.cancel");
  if (denied) return denied;
  const { companyId, userId } = ctx;
  try {
    await cancelSale(companyId, saleId, userId);
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء إلغاء الفاتورة") };
  }
  revalidatePath(`/dashboard/sales/${saleId}`);
  revalidatePath("/dashboard/sales");
  revalidatePath("/dashboard/inventory/stock");
  return { success: true };
}

export async function updateSaleAction(saleId: number, formData: FormData) {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "sales.edit");
  if (denied) return denied;
  const { companyId, userId } = ctx;

  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  let lines: CreateSaleLine[];
  try {
    lines = z.array(lineSchema).min(1).parse(JSON.parse(parsed.data.linesJson));
  } catch {
    return { error: "بيانات أصناف الفاتورة غير صحيحة" };
  }

  let resultId = saleId;
  try {
    const updated = await updateSale({
      companyId,
      saleId,
      userId,
      customerId: parsed.data.customerId,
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

  revalidatePath("/dashboard/sales");
  revalidatePath(`/dashboard/sales/${saleId}`);
  revalidatePath(`/dashboard/sales/${resultId}`);
  revalidatePath("/dashboard/inventory/stock");
  redirect(`/dashboard/sales/${resultId}`);
}

export async function deleteOrCancelSaleAction(saleId: number): Promise<{ error?: string; success?: boolean }> {
  const ctx = await requireTenant();
  const sale = await ctx.db.sale.findFirst({ where: { id: saleId } });
  if (!sale) return { error: "الفاتورة غير موجودة" };
  const perm = sale.status === "DRAFT" ? "sales.delete" : "sales.cancel";
  const denied = await checkPermission(ctx, perm);
  if (denied) return denied;

  try {
    await deleteOrCancelSale(ctx.companyId, saleId, ctx.userId);
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء حذف/إلغاء الفاتورة") };
  }
  revalidatePath("/dashboard/sales");
  revalidatePath("/dashboard/inventory/stock");
  if (sale.status === "DRAFT") redirect("/dashboard/sales");
  revalidatePath(`/dashboard/sales/${saleId}`);
  return { success: true };
}

export async function cancelSaleReturnAction(returnId: number): Promise<{ error?: string; success?: boolean }> {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "sale_returns.cancel");
  if (denied) return denied;
  try {
    await cancelSaleReturn(ctx.companyId, returnId, ctx.userId);
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء إلغاء المرتجع") };
  }
  revalidatePath("/dashboard/sales");
  revalidatePath("/dashboard/inventory/stock");
  return { success: true };
}
