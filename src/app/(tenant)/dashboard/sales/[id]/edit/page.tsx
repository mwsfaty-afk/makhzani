import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { requireTenant } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { SaleForm } from "../../new/sale-form";

export default async function EditSalePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, companyId } = await requireTenant();

  const sale = await prisma.sale.findFirst({
    where: { id: Number(id), companyId },
    include: { items: true },
  });
  if (!sale || sale.status === "CANCELLED") notFound();

  const [customers, warehouses, items, company] = await Promise.all([
    db.customer.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    db.warehouse.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    db.item.findMany({
      where: { isActive: true },
      include: { baseUnit: true, salesUnit: true },
      orderBy: { nameAr: "asc" },
    }),
    prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: { taxEnabled: true } }),
  ]);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Link
        href={`/dashboard/sales/${sale.id}`}
        className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronRight className="size-4" />
        {sale.docNo}
      </Link>
      <h1 className="text-2xl font-bold">تعديل فاتورة بيع {sale.docNo}</h1>
      {sale.status === "POSTED" && (
        <p className="text-sm text-warning">
          الفاتورة معتمدة: سيتم إلغاؤها بعكس أثرها وإنشاء فاتورة جديدة بالقيم المعدَّلة.
        </p>
      )}

      <SaleForm
        customers={customers.map((c) => ({ id: c.id, label: `${c.name} (${c.code})` }))}
        warehouses={warehouses.map((w) => ({ id: w.id, label: w.name }))}
        items={items.map((i) => ({
          id: i.id,
          label: `${i.nameAr ?? i.name} (${i.code})`,
          baseUnitId: i.baseUnitId,
          baseUnitLabel: i.baseUnit.nameAr,
          salesUnitId: i.salesUnitId,
          salesUnitLabel: i.salesUnit?.nameAr ?? null,
          salesUnitFactor: Number(i.salesUnitFactor),
          salePrice: Number(i.salePrice),
          taxRate: Number(i.taxRate),
        }))}
        taxEnabled={company.taxEnabled}
        initial={{
          saleId: sale.id,
          customerId: sale.customerId,
          warehouseId: sale.warehouseId,
          date: sale.date.toISOString().slice(0, 10),
          paidAmount: sale.paidAmount.toString(),
          notes: sale.notes ?? undefined,
          lines: sale.items.map((l) => {
            const lineSub = Number(l.qty) * Number(l.unitPrice) - Number(l.discount);
            const taxRate = lineSub > 0 ? (Number(l.tax) / lineSub) * 100 : 0;
            return {
              itemId: l.itemId,
              unitId: l.unitId,
              qty: l.qty.toString(),
              unitPrice: l.unitPrice.toString(),
              discount: l.discount.toString(),
              taxRate: String(Math.round(taxRate * 100) / 100),
            };
          }),
        }}
      />
    </div>
  );
}
