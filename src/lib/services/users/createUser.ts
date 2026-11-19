import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { tenantPrisma } from "@/lib/db/tenant";
import { assertSubscriptionActive } from "@/lib/services/billing/subscriptionGuard";

export type CreateUserInput = {
  companyId: number;
  name: string;
  email: string;
  password: string;
  roleId: number;
  phone?: string;
};

/**
 * إضافة مستخدم جديد للشركة بدور جاهز. يمر عبر tenantPrisma لفرض حد maxUsers
 * وصلاحية الاشتراك. لا يُسمح بتعيين دور Owner (مالك واحد فقط عند التسجيل).
 */
export async function createCompanyUser(input: CreateUserInput) {
  await assertSubscriptionActive(input.companyId);

  const email = input.email.toLowerCase().trim();
  if (input.password.length < 8) throw new Error("كلمة المرور يجب أن تكون 8 أحرف على الأقل");

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new Error("هذا البريد الإلكتروني مستخدم بالفعل");

  const role = await prisma.role.findFirst({
    where: { id: input.roleId, companyId: input.companyId },
  });
  if (!role) throw new Error("الدور غير موجود");
  if (role.name === "Owner") throw new Error("لا يمكن تعيين دور المالك لمستخدم جديد");

  const passwordHash = await bcrypt.hash(input.password, 12);
  const db = tenantPrisma(input.companyId);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return db.user.create({
    data: {
      name: input.name.trim(),
      email,
      phone: input.phone?.trim() || undefined,
      passwordHash,
      roleId: role.id,
      isOwner: false,
      isActive: true,
    } as any,
  });
}
