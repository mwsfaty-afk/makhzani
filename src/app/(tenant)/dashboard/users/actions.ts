"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireTenant } from "@/lib/auth/session";
import { checkPermission } from "@/lib/auth/permissions";
import { toUserErrorMessage } from "@/lib/errors";
import { createCompanyUser } from "@/lib/services/users/createUser";
import { updateCompanyUser } from "@/lib/services/users/updateUser";
import { deactivateCompanyUser } from "@/lib/services/users/deactivateUser";
import { SubscriptionExpiredError } from "@/lib/services/billing/subscriptionGuard";
import { PlanLimitExceededError } from "@/lib/services/billing/enforceLimit";

const createSchema = z.object({
  name: z.string().min(1, "الاسم مطلوب"),
  email: z.string().email("بريد إلكتروني غير صحيح"),
  password: z.string().min(8, "كلمة المرور يجب أن تكون 8 أحرف على الأقل"),
  roleId: z.coerce.number().int().positive("اختر الدور"),
  phone: z.string().optional(),
});

export async function createUserAction(formData: FormData) {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "users.create");
  if (denied) return denied;

  const parsed = createSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  try {
    await createCompanyUser({
      companyId: ctx.companyId,
      name: parsed.data.name,
      email: parsed.data.email,
      password: parsed.data.password,
      roleId: parsed.data.roleId,
      phone: parsed.data.phone,
    });
  } catch (err) {
    if (err instanceof SubscriptionExpiredError || err instanceof PlanLimitExceededError) {
      return { error: err.message };
    }
    return { error: toUserErrorMessage(err, "تعذّر إنشاء المستخدم") };
  }

  revalidatePath("/dashboard/users");
  revalidatePath("/dashboard");
  return { success: true };
}

const updateSchema = z.object({
  userId: z.coerce.number().int().positive(),
  roleId: z.coerce.number().int().positive("اختر الدور"),
  isActive: z.enum(["true", "false"]).optional(),
  name: z.string().min(1, "الاسم مطلوب").optional(),
});

export async function updateUserAction(formData: FormData) {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "users.edit");
  if (denied) return denied;

  const parsed = updateSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  try {
    await updateCompanyUser({
      companyId: ctx.companyId,
      userId: parsed.data.userId,
      roleId: parsed.data.roleId,
      name: parsed.data.name,
      isActive: parsed.data.isActive === undefined ? undefined : parsed.data.isActive === "true",
    });
  } catch (err) {
    if (err instanceof SubscriptionExpiredError) return { error: err.message };
    return { error: toUserErrorMessage(err, "تعذّر تحديث المستخدم") };
  }

  revalidatePath("/dashboard/users");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function deactivateUserAction(userId: number): Promise<{ error?: string; success?: boolean }> {
  const ctx = await requireTenant();
  const denied = await checkPermission(ctx, "users.delete");
  if (denied) return denied;

  try {
    await deactivateCompanyUser(ctx.companyId, userId, ctx.userId);
  } catch (err) {
    if (err instanceof SubscriptionExpiredError) return { error: err.message };
    return { error: toUserErrorMessage(err, "تعذّر تعطيل المستخدم") };
  }

  revalidatePath("/dashboard/users");
  revalidatePath("/dashboard");
  return { success: true };
}
