"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireTenant } from "@/lib/auth/session";
import { checkPermission } from "@/lib/auth/permissions";
import { toUserErrorMessage } from "@/lib/errors";
import { createStockTake } from "@/lib/services/inventory/createStockTake";
import { postStockTake } from "@/lib/services/inventory/postStockTake";
import { deleteOrCancelStockTake } from "@/lib/services/inventory/cancelStockTake";

export async function createStockTakeAction(formData: FormData) {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "stock_takes.create");
  if (denied) return denied;
  const { companyId, userId } = ctx;
  const warehouseId = Number(formData.get("warehouseId"));

  let stockTakeId: number;
  try {
    const stockTake = await createStockTake({ companyId, userId, warehouseId });
    stockTakeId = stockTake.id;
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء تجهيز الجرد") };
  }

  revalidatePath("/dashboard/inventory/stock-take");
  redirect(`/dashboard/inventory/stock-take/${stockTakeId}`);
}

export async function postStockTakeAction(stockTakeId: number, formData: FormData) {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "stock_takes.approve");
  if (denied) return denied;
  const { companyId, userId } = ctx;

  const counts = JSON.parse(String(formData.get("countsJson") ?? "[]")) as {
    stockTakeItemId: number;
    actualQty: number;
  }[];

  try {
    await postStockTake(companyId, stockTakeId, userId, counts);
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء اعتماد الجرد") };
  }

  revalidatePath(`/dashboard/inventory/stock-take/${stockTakeId}`);
  revalidatePath("/dashboard/inventory/stock-take");
  revalidatePath("/dashboard/inventory/stock");
  redirect(`/dashboard/inventory/stock-take/${stockTakeId}`);
}

export async function deleteOrCancelStockTakeAction(stockTakeId: number): Promise<{ error?: string; success?: boolean }> {
  const ctx = await requireTenant();
  const take = await ctx.db.stockTake.findFirst({ where: { id: stockTakeId } });
  if (!take) return { error: "الجرد غير موجود" };
  const perm = take.status === "DRAFT" ? "stock_takes.delete" : "stock_takes.cancel";
  const denied = await checkPermission(ctx, perm);
  if (denied) return denied;

  try {
    await deleteOrCancelStockTake(ctx.companyId, stockTakeId, ctx.userId);
  } catch (err) {
    return { error: toUserErrorMessage(err, "حدث خطأ أثناء حذف/إلغاء الجرد") };
  }
  revalidatePath("/dashboard/inventory/stock-take");
  revalidatePath("/dashboard/inventory/stock");
  if (take.status === "DRAFT") redirect("/dashboard/inventory/stock-take");
  revalidatePath(`/dashboard/inventory/stock-take/${stockTakeId}`);
  return { success: true };
}
