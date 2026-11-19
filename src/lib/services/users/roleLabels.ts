/** تسميات عربية لأدوار الشركة الافتراضية (أسماء Role.name الإنجليزية كما تُنشأ في registerCompany). */
export const ROLE_LABELS_AR: Record<string, string> = {
  Owner: "المالك",
  Admin: "مدير",
  Accountant: "محاسب",
  "Warehouse Manager": "مدير المخزن",
  Storekeeper: "أمين مخزن",
  Sales: "مبيعات",
  Cashier: "كاشير",
  Viewer: "مشاهد",
};

export function roleLabelAr(name: string): string {
  return ROLE_LABELS_AR[name] ?? name;
}
