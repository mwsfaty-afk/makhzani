import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { createTestCompany, deleteTestCompany } from "./helpers/testCompany";
import { createCompanyUser } from "@/lib/services/users/createUser";
import { updateCompanyUser } from "@/lib/services/users/updateUser";
import { deactivateCompanyUser } from "@/lib/services/users/deactivateUser";
import { createStockOrder } from "@/lib/services/inventory/createStockOrder";
import { postStockOrder } from "@/lib/services/inventory/postStockOrder";
import { cancelStockOrder } from "@/lib/services/inventory/cancelStockOrder";
import { deleteOrCancelStockOrder } from "@/lib/services/inventory/updateStockOrder";
import { createSale } from "@/lib/services/sales/createSale";
import { postSale } from "@/lib/services/sales/postSale";
import { deleteOrCancelSale } from "@/lib/services/sales/updateSale";

describe("users + document cancel/delete", () => {
  let companyId: number;
  let userId: number;
  let warehouseId: number;
  let unitId: number;
  let itemId: number;
  let customerId: number;
  let salesRoleId: number;

  beforeAll(async () => {
    const co = await createTestCompany();
    companyId = co.companyId;
    userId = co.userId;
    warehouseId = co.warehouseId;

    // رفع حد المستخدمين للتجربة — الخطة التجريبية تسمح بمستخدمين فقط
    await prisma.subscription.update({
      where: { companyId },
      data: { planId: (await prisma.plan.findUniqueOrThrow({ where: { code: "professional" } })).id, status: "ACTIVE" },
    });

    const unit = await prisma.unit.create({
      data: { companyId, name: "Piece", nameAr: "قطعة" },
    });
    unitId = unit.id;

    const item = await prisma.item.create({
      data: {
        companyId,
        code: "T-ITEM-1",
        name: "Test Item",
        nameAr: "صنف اختبار",
        baseUnitId: unitId,
        purchasePrice: 10,
        salePrice: 15,
      },
    });
    itemId = item.id;

    const customer = await prisma.customer.create({
      data: { companyId, code: "C1", name: "عميل اختبار" },
    });
    customerId = customer.id;

    const salesRole = await prisma.role.findFirstOrThrow({
      where: { companyId, name: "Sales" },
    });
    salesRoleId = salesRole.id;
  }, 60000);

  afterAll(async () => {
    await deleteTestCompany(companyId);
  }, 60000);

  it("creates a company user with an assignable role", async () => {
    const email = `test_user_${Date.now()}@example.test`;
    const user = await createCompanyUser({
      companyId,
      name: "موظف مبيعات",
      email,
      password: "Password123!",
      roleId: salesRoleId,
    });
    expect(user.roleId).toBe(salesRoleId);
    expect(user.isOwner).toBe(false);
    expect(user.isActive).toBe(true);

    await updateCompanyUser({ companyId, userId: user.id, name: "موظف محدّث" });
    const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(updated.name).toBe("موظف محدّث");

    await deactivateCompanyUser(companyId, user.id, userId);
    const deactivated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(deactivated.isActive).toBe(false);
  });

  it("rejects assigning Owner role to a new user", async () => {
    const ownerRole = await prisma.role.findFirstOrThrow({ where: { companyId, name: "Owner" } });
    await expect(
      createCompanyUser({
        companyId,
        name: "محاولة مالك",
        email: `owner_try_${Date.now()}@example.test`,
        password: "Password123!",
        roleId: ownerRole.id,
      }),
    ).rejects.toThrow(/المالك/);
  });

  it("cancels a posted stock IN order and restores stock to zero", async () => {
    const order = await createStockOrder({
      companyId,
      userId,
      warehouseId,
      direction: "IN",
      reason: "opening",
      date: new Date(),
      lines: [{ itemId, qty: 5, unitCost: 10 }],
    });
    await postStockOrder(companyId, order.id, userId);

    const balAfterPost = await prisma.stockBalance.findUnique({
      where: { companyId_itemId_warehouseId: { companyId, itemId, warehouseId } },
    });
    expect(Number(balAfterPost?.qty)).toBe(5);

    await cancelStockOrder(companyId, order.id, userId);

    const balAfterCancel = await prisma.stockBalance.findUnique({
      where: { companyId_itemId_warehouseId: { companyId, itemId, warehouseId } },
    });
    expect(Number(balAfterCancel?.qty)).toBe(0);

    const cancelled = await prisma.stockAdjustment.findUniqueOrThrow({ where: { id: order.id } });
    expect(cancelled.status).toBe("CANCELLED");
  });

  it("hard-deletes a draft stock order", async () => {
    const order = await createStockOrder({
      companyId,
      userId,
      warehouseId,
      direction: "IN",
      reason: "opening",
      date: new Date(),
      lines: [{ itemId, qty: 2, unitCost: 10 }],
    });
    const result = await deleteOrCancelStockOrder(companyId, order.id, userId);
    expect(result.mode).toBe("deleted");
    const gone = await prisma.stockAdjustment.findUnique({ where: { id: order.id } });
    expect(gone).toBeNull();
  });

  it("cancels a posted sale and restores stock", async () => {
    // توريد كمية للبيع
    const inOrder = await createStockOrder({
      companyId,
      userId,
      warehouseId,
      direction: "IN",
      reason: "opening",
      date: new Date(),
      lines: [{ itemId, qty: 10, unitCost: 10 }],
    });
    await postStockOrder(companyId, inOrder.id, userId);

    const sale = await createSale({
      companyId,
      userId,
      customerId,
      warehouseId,
      date: new Date(),
      lines: [{ itemId, unitId, qty: 3, unitPrice: 15 }],
    });
    await postSale(companyId, sale.id, userId);

    const balAfterSale = await prisma.stockBalance.findUnique({
      where: { companyId_itemId_warehouseId: { companyId, itemId, warehouseId } },
    });
    const qtyAfterSale = Number(balAfterSale?.qty ?? 0);

    await deleteOrCancelSale(companyId, sale.id, userId);

    const balAfterCancel = await prisma.stockBalance.findUnique({
      where: { companyId_itemId_warehouseId: { companyId, itemId, warehouseId } },
    });
    expect(Number(balAfterCancel?.qty)).toBe(qtyAfterSale + 3);

    const cancelled = await prisma.sale.findUniqueOrThrow({ where: { id: sale.id } });
    expect(cancelled.status).toBe("CANCELLED");
  });
});
