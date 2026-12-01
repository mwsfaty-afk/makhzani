import { prisma } from "@/lib/db/prisma";
import { getProfitReport } from "@/lib/services/reports/getProfitReport";
import type { ExportTable } from "./types";

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "مسودة",
  POSTED: "معتمدة",
  CANCELLED: "ملغاة",
};

function parseDateRange(searchParams: URLSearchParams) {
  const now = new Date();
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  const dateFrom = from ? new Date(from) : new Date(now.getFullYear(), now.getMonth(), 1);
  const dateTo = to ? new Date(`${to}T23:59:59`) : now;
  return { dateFrom, dateTo };
}

export async function buildSalesReportTable(companyId: number, searchParams: URLSearchParams): Promise<ExportTable> {
  const { dateFrom, dateTo } = parseDateRange(searchParams);
  const sales = await prisma.sale.findMany({
    where: { companyId, date: { gte: dateFrom, lte: dateTo } },
    include: { customer: true, warehouse: true },
    orderBy: { date: "desc" },
  });
  const postedTotal = sales.filter((s) => s.status === "POSTED").reduce((sum, s) => sum + Number(s.grandTotal), 0);

  return {
    title: "تقرير المبيعات",
    subtitle: `من ${dateFrom.toLocaleDateString("ar-EG")} إلى ${dateTo.toLocaleDateString("ar-EG")}`,
    columns: [
      { key: "docNo", header: "رقم الفاتورة", width: 16 },
      { key: "date", header: "التاريخ", width: 12 },
      { key: "customer", header: "العميل", width: 20 },
      { key: "warehouse", header: "المخزن", width: 16 },
      { key: "total", header: "الإجمالي", width: 14, align: "center" },
      { key: "status", header: "الحالة", width: 12, align: "center" },
    ],
    rows: sales.map((s) => ({
      docNo: s.docNo,
      date: s.date.toLocaleDateString("ar-EG"),
      customer: s.customer.name,
      warehouse: s.warehouse.name,
      total: s.grandTotal.toString(),
      status: STATUS_LABELS[s.status] ?? s.status,
    })),
    summary: [
      { label: "عدد الفواتير", value: String(sales.length) },
      { label: "إجمالي المعتمدة", value: postedTotal.toLocaleString("ar") },
    ],
  };
}

export async function buildPurchasesReportTable(companyId: number, searchParams: URLSearchParams): Promise<ExportTable> {
  const { dateFrom, dateTo } = parseDateRange(searchParams);
  const purchases = await prisma.purchase.findMany({
    where: { companyId, date: { gte: dateFrom, lte: dateTo } },
    include: { supplier: true, warehouse: true },
    orderBy: { date: "desc" },
  });
  const postedTotal = purchases
    .filter((p) => p.status === "POSTED")
    .reduce((sum, p) => sum + Number(p.grandTotal), 0);

  return {
    title: "تقرير المشتريات",
    subtitle: `من ${dateFrom.toLocaleDateString("ar-EG")} إلى ${dateTo.toLocaleDateString("ar-EG")}`,
    columns: [
      { key: "docNo", header: "رقم الفاتورة", width: 16 },
      { key: "date", header: "التاريخ", width: 12 },
      { key: "supplier", header: "المورد", width: 20 },
      { key: "warehouse", header: "المخزن", width: 16 },
      { key: "total", header: "الإجمالي", width: 14, align: "center" },
      { key: "status", header: "الحالة", width: 12, align: "center" },
    ],
    rows: purchases.map((p) => ({
      docNo: p.docNo,
      date: p.date.toLocaleDateString("ar-EG"),
      supplier: p.supplier.name,
      warehouse: p.warehouse.name,
      total: p.grandTotal.toString(),
      status: STATUS_LABELS[p.status] ?? p.status,
    })),
    summary: [
      { label: "عدد الفواتير", value: String(purchases.length) },
      { label: "إجمالي المعتمدة", value: postedTotal.toLocaleString("ar") },
    ],
  };
}

export async function buildLowStockTable(companyId: number): Promise<ExportTable> {
  const items = await prisma.item.findMany({
    where: { companyId, isActive: true, reorderPoint: { gt: 0 } },
    include: { stockBalances: true },
  });
  const rows = items.flatMap((item) => {
    const totalQty = item.stockBalances.reduce((sum, b) => sum + Number(b.qty), 0);
    if (totalQty > Number(item.reorderPoint)) return [];
    return [
      {
        name: item.nameAr ?? item.name,
        code: item.code,
        qty: totalQty,
        reorder: Number(item.reorderPoint),
      },
    ];
  });

  return {
    title: "الأصناف تحت حد الطلب",
    columns: [
      { key: "name", header: "الصنف", width: 24 },
      { key: "code", header: "الكود", width: 14 },
      { key: "qty", header: "الرصيد الحالي", width: 14, align: "center" },
      { key: "reorder", header: "حد إعادة الطلب", width: 14, align: "center" },
    ],
    rows,
    summary: [{ label: "عدد الأصناف", value: String(rows.length) }],
  };
}

export async function buildInventoryValuationTable(companyId: number): Promise<ExportTable> {
  const balances = await prisma.stockBalance.findMany({
    where: { companyId, qty: { not: 0 } },
    include: { item: true, warehouse: true },
    orderBy: [{ item: { nameAr: "asc" } }],
  });
  const rows = balances.map((b) => {
    const qty = Number(b.qty);
    const avgCost = Number(b.avgCost);
    return {
      name: b.item.nameAr ?? b.item.name,
      warehouse: b.warehouse.name,
      qty,
      avgCost,
      value: Math.round(qty * avgCost * 10000) / 10000,
    };
  });
  const totalValue = rows.reduce((sum, r) => sum + Number(r.value), 0);

  return {
    title: "تقييم المخزون",
    columns: [
      { key: "name", header: "الصنف", width: 24 },
      { key: "warehouse", header: "المخزن", width: 16 },
      { key: "qty", header: "الكمية", width: 12, align: "center" },
      { key: "avgCost", header: "متوسط التكلفة", width: 14, align: "center" },
      { key: "value", header: "القيمة", width: 14, align: "center" },
    ],
    rows,
    summary: [{ label: "إجمالي قيمة المخزون", value: totalValue.toLocaleString("ar") }],
  };
}

export async function buildDeadStockTable(companyId: number, searchParams: URLSearchParams): Promise<ExportTable> {
  const daysParam = searchParams.get("days");
  const days = [30, 60, 90].includes(Number(daysParam)) ? Number(daysParam) : 60;
  const now = new Date();
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  const [balances, lastOutMovements] = await Promise.all([
    prisma.stockBalance.findMany({
      where: { companyId, qty: { gt: 0 } },
      include: { item: true, warehouse: true },
    }),
    prisma.stockMovement.groupBy({
      by: ["itemId", "warehouseId"],
      where: { companyId, qtyOut: { gt: 0 } },
      _max: { movementDate: true },
    }),
  ]);

  const lastOutMap = new Map(lastOutMovements.map((m) => [`${m.itemId}-${m.warehouseId}`, m._max.movementDate]));
  const rows = balances.flatMap((b) => {
    const lastOut = lastOutMap.get(`${b.itemId}-${b.warehouseId}`) ?? null;
    const isDead = !lastOut || lastOut < cutoff;
    if (!isDead) return [];
    return [
      {
        name: b.item.nameAr ?? b.item.name,
        code: b.item.code,
        warehouse: b.warehouse.name,
        qty: Number(b.qty),
        lastOut: lastOut ? lastOut.toLocaleDateString("ar-EG") : "لم يتحرك إطلاقًا",
      },
    ];
  });

  return {
    title: "الأصناف الراكدة",
    subtitle: `بدون حركة صرف منذ ${days} يومًا`,
    columns: [
      { key: "name", header: "الصنف", width: 22 },
      { key: "code", header: "الكود", width: 12 },
      { key: "warehouse", header: "المخزن", width: 14 },
      { key: "qty", header: "الرصيد", width: 12, align: "center" },
      { key: "lastOut", header: "آخر حركة صرف", width: 16 },
    ],
    rows,
    summary: [{ label: "عدد الأصناف", value: String(rows.length) }],
  };
}

export async function buildFastMovingTable(companyId: number, searchParams: URLSearchParams): Promise<ExportTable> {
  const { dateFrom, dateTo } = parseDateRange(searchParams);
  const grouped = await prisma.stockMovement.groupBy({
    by: ["itemId"],
    where: { companyId, qtyOut: { gt: 0 }, movementDate: { gte: dateFrom, lte: dateTo } },
    _sum: { qtyOut: true },
    orderBy: { _sum: { qtyOut: "desc" } },
    take: 20,
  });
  const items = await prisma.item.findMany({ where: { id: { in: grouped.map((g) => g.itemId) } } });
  const itemById = new Map(items.map((i) => [i.id, i]));

  return {
    title: "الأصناف الأكثر حركة",
    subtitle: `من ${dateFrom.toLocaleDateString("ar-EG")} إلى ${dateTo.toLocaleDateString("ar-EG")}`,
    columns: [
      { key: "name", header: "الصنف", width: 24 },
      { key: "code", header: "الكود", width: 14 },
      { key: "qtyOut", header: "إجمالي الكمية الصادرة", width: 18, align: "center" },
    ],
    rows: grouped.map((g) => {
      const item = itemById.get(g.itemId);
      return {
        name: item?.nameAr ?? item?.name ?? "—",
        code: item?.code ?? "—",
        qtyOut: Number(g._sum.qtyOut ?? 0),
      };
    }),
  };
}

export async function buildExpiringTable(companyId: number, searchParams: URLSearchParams): Promise<ExportTable | null> {
  const company = await prisma.company.findUniqueOrThrow({
    where: { id: companyId },
    select: { expiryTrackingEnabled: true },
  });
  if (!company.expiryTrackingEnabled) return null;

  const daysParam = searchParams.get("days");
  const days = [30, 60, 90].includes(Number(daysParam)) ? Number(daysParam) : 60;
  const now = new Date();
  const cutoff = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  const [movements, balances] = await Promise.all([
    prisma.stockMovement.findMany({
      where: { companyId, expiryDate: { not: null, lte: cutoff } },
      include: { item: true, warehouse: true },
      orderBy: { expiryDate: "asc" },
    }),
    prisma.stockBalance.findMany({ where: { companyId, qty: { gt: 0 } } }),
  ]);

  const balanceMap = new Map(balances.map((b) => [`${b.itemId}-${b.warehouseId}`, Number(b.qty)]));
  const seen = new Set<string>();
  const rows = movements.flatMap((m) => {
    const key = `${m.itemId}-${m.warehouseId}`;
    const currentQty = balanceMap.get(key);
    if (!currentQty || seen.has(key)) return [];
    seen.add(key);
    return [
      {
        name: m.item.nameAr ?? m.item.name,
        code: m.item.code,
        warehouse: m.warehouse.name,
        qty: currentQty,
        expiry: m.expiryDate!.toLocaleDateString("ar-EG"),
      },
    ];
  });

  return {
    title: "أصناف قرب انتهاء الصلاحية",
    subtitle: `خلال ${days} يومًا القادمة`,
    columns: [
      { key: "name", header: "الصنف", width: 22 },
      { key: "code", header: "الكود", width: 12 },
      { key: "warehouse", header: "المخزن", width: 14 },
      { key: "qty", header: "الرصيد الحالي", width: 14, align: "center" },
      { key: "expiry", header: "تاريخ الصلاحية", width: 14 },
    ],
    rows,
    summary: [{ label: "عدد التنبيهات", value: String(rows.length) }],
  };
}

export async function buildProfitReportTable(companyId: number, searchParams: URLSearchParams): Promise<ExportTable> {
  const { dateFrom, dateTo } = parseDateRange(searchParams);
  const report = await getProfitReport(companyId, dateFrom, dateTo);

  return {
    title: "تقرير الأرباح",
    subtitle: `من ${dateFrom.toLocaleDateString("ar-EG")} إلى ${dateTo.toLocaleDateString("ar-EG")} — فواتير معتمدة فقط`,
    meta: [
      { label: "عدد الفواتير", value: String(report.summary.invoiceCount) },
      { label: "الإيراد بدون ضريبة", value: report.summary.revenue.toLocaleString("ar") },
      { label: "تكلفة البضاعة", value: report.summary.cost.toLocaleString("ar") },
      { label: "صافي الربح", value: report.summary.profit.toLocaleString("ar") },
      { label: "هامش الربح %", value: `${report.summary.marginPercent.toFixed(1)}%` },
    ],
    columns: [
      { key: "label", header: "الصنف", width: 24 },
      { key: "qty", header: "الكمية", width: 12, align: "center" },
      { key: "revenue", header: "الإيراد", width: 14, align: "center" },
      { key: "cost", header: "التكلفة", width: 14, align: "center" },
      { key: "profit", header: "الربح", width: 14, align: "center" },
    ],
    rows: report.byItem.map((r) => ({
      label: r.label,
      qty: r.qty,
      revenue: r.revenue.toLocaleString("ar"),
      cost: r.cost.toLocaleString("ar"),
      profit: r.profit.toLocaleString("ar"),
    })),
    summary: [{ label: "صافي الربح", value: report.summary.profit.toLocaleString("ar") }],
  };
}
