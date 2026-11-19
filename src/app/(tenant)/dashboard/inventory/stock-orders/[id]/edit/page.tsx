import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { requireTenant } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { StockOrderForm } from "../../new/stock-order-form";

export default async function EditStockOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, companyId } = await requireTenant();

  const order = await prisma.stockAdjustment.findFirst({
    where: { id: Number(id), companyId },
    include: { items: true },
  });
  if (!order || order.status === "CANCELLED") notFound();

  const [warehouses, items] = await Promise.all([
    db.warehouse.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    db.item.findMany({
      where: { isActive: true },
      include: { baseUnit: true },
      orderBy: { nameAr: "asc" },
    }),
  ]);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Link
        href={`/dashboard/inventory/stock-orders/${order.id}`}
        className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronRight className="size-4" />
        {order.docNo}
      </Link>
      <h1 className="text-2xl font-bold">تعديل الأمر {order.docNo}</h1>
      {order.status === "POSTED" && (
        <p className="text-sm text-warning">
          الأمر معتمد: سيتم إلغاؤه بعكس أثر المخزون وإنشاء أمر جديد بالقيم المعدَّلة.
        </p>
      )}

      <StockOrderForm
        warehouses={warehouses.map((w) => ({ id: w.id, label: w.name }))}
        items={items.map((i) => ({
          id: i.id,
          label: `${i.nameAr ?? i.name} (${i.code})`,
          baseUnitLabel: i.baseUnit.nameAr,
        }))}
        initial={{
          orderId: order.id,
          warehouseId: order.warehouseId,
          direction: order.direction as "IN" | "OUT",
          reason: order.reason,
          date: order.date.toISOString().slice(0, 10),
          notes: order.notes ?? undefined,
          lines: order.items.map((l) => ({
            itemId: l.itemId,
            qty: l.qty.toString(),
            unitCost: l.unitCost.toString(),
            expiryDate: l.expiryDate ? l.expiryDate.toISOString().slice(0, 10) : "",
          })),
        }}
      />
    </div>
  );
}
