import { prisma } from "@/lib/db/prisma";
import { assertSubscriptionActive } from "@/lib/services/billing/subscriptionGuard";

export type UpdateUserInput = {
  companyId: number;
  userId: number;
  roleId?: number;
  isActive?: boolean;
  name?: string;
  phone?: string | null;
};

/**
 * تحديث دور/حالة/بيانات مستخدم داخل الشركة. يمنع تعديل أو تعطيل المالك.
 */
export async function updateCompanyUser(input: UpdateUserInput) {
  await assertSubscriptionActive(input.companyId);

  const user = await prisma.user.findFirst({
    where: { id: input.userId, companyId: input.companyId },
  });
  if (!user) throw new Error("المستخدم غير موجود");
  if (user.isOwner) throw new Error("لا يمكن تعديل حساب المالك من هنا");

  if (input.roleId !== undefined) {
    const role = await prisma.role.findFirst({
      where: { id: input.roleId, companyId: input.companyId },
    });
    if (!role) throw new Error("الدور غير موجود");
    if (role.name === "Owner") throw new Error("لا يمكن تعيين دور المالك");
  }

  return prisma.user.update({
    where: { id: user.id },
    data: {
      ...(input.roleId !== undefined ? { roleId: input.roleId } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.phone !== undefined ? { phone: input.phone?.trim() || null } : {}),
    },
  });
}
