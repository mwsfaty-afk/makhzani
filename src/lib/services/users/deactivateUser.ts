import { prisma } from "@/lib/db/prisma";
import { assertSubscriptionActive } from "@/lib/services/billing/subscriptionGuard";

/**
 * تعطيل مستخدم (حذف منطقي) — يمنع تعطيل المالك أو تعطيل النفس.
 * لا نحذف الصف صلبًا لأن userId يظهر في مستندات تاريخية.
 */
export async function deactivateCompanyUser(companyId: number, userId: number, actorUserId: number) {
  await assertSubscriptionActive(companyId);

  if (userId === actorUserId) throw new Error("لا يمكنك تعطيل حسابك الحالي");

  const user = await prisma.user.findFirst({
    where: { id: userId, companyId },
  });
  if (!user) throw new Error("المستخدم غير موجود");
  if (user.isOwner) throw new Error("لا يمكن تعطيل حساب المالك");
  if (!user.isActive) throw new Error("المستخدم معطّل بالفعل");

  return prisma.user.update({
    where: { id: user.id },
    data: { isActive: false },
  });
}
