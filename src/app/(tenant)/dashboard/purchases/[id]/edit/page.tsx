import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { requireTenant } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { PurchaseForm } from "../../new/purchase-form";

export default async function EditPurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, companyId } = await requireTenant();

  const purchase = await prisma.purchase.findFirst({
    where: { id: Number(id), companyId },
    include: { items: true },
  });
  if (!purchase || purchase.status === "CANCELLED") notFound();

  const [suppliers, warehouses, items, company] = await Promise.all([
    db.supplier.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    db.warehouse.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    db.item.findMany({
      where: { isActive: true },
      include: { baseUnit: true, purchaseUnit: true },
      orderBy: { nameAr: "asc" },
    }),
    prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: { taxEnabled: true } }),
  ]);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Link
        href={`/dashboard/purchases/${purchase.id}`}
        className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronRight className="size-4" />
        {purchase.docNo}
      </Link>
      <h1 className="text-2xl font-bold">تعديل فاتورة شراء {purchase.docNo}</h1>
      {purchase.status === "POSTED" && (
        <p className="text-sm text-warning">
          الفاتورة معتمدة: سيتم إلغاؤها بعكس أثرها وإنشاء فاتورة جديدة بالقيم المعدَّلة.
        </p>
      )}

      <PurchaseForm
        suppliers={suppliers.map((s) => ({ id: s.id, label: `${s.name} (${s.code})` }))}
        warehouses={warehouses.map((w) => ({ id: w.id, label: w.name }))}
        items={items.map((i) => ({
          id: i.id,
          label: `${i.nameAr ?? i.name} (${i.code})`,
          baseUnitId: i.baseUnitId,
          baseUnitLabel: i.baseUnit.nameAr,
          purchaseUnitId: i.purchaseUnitId,
          purchaseUnitLabel: i.purchaseUnit?.nameAr ?? null,
          purchaseUnitFactor: Number(i.purchaseUnitFactor),
          purchasePrice: Number(i.purchasePrice),
          taxRate: Number(i.taxRate),
        }))}
        taxEnabled={company.taxEnabled}
        initial={{
          purchaseId: purchase.id,
          supplierId: purchase.supplierId,
          warehouseId: purchase.warehouseId,
          date: purchase.date.toISOString().slice(0, 10),
          paidAmount: purchase.paidAmount.toString(),
          lines: purchase.items.map((l) => {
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
