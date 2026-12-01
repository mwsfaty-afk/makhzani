import Link from "next/link";
import { FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";

/** أزرار تصدير موحّدة: Excel للتحميل المباشر، وPDF يفتح صفحة طباعة منسّقة. */
export function ExportButtons({ excelHref, pdfHref }: { excelHref: string; pdfHref: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" render={<Link href={excelHref} />}>
        <FileSpreadsheet />
        Excel
      </Button>
      <Button variant="outline" size="sm" render={<Link href={pdfHref} target="_blank" />}>
        <FileText />
        PDF
      </Button>
    </div>
  );
}
