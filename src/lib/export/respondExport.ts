import type { CompanyExportHeader, ExportTable } from "./types";
import { buildExcelBuffer, excelResponse } from "./excelWorkbook";
import { buildPrintableHtml, pdfHtmlResponse } from "./pdfHtml";

export async function respondExport(
  format: "excel" | "pdf",
  company: CompanyExportHeader,
  table: ExportTable,
  filenameBase: string,
) {
  if (format === "excel") {
    const buffer = await buildExcelBuffer(company, table);
    return excelResponse(`${filenameBase}.xlsx`, buffer);
  }
  return pdfHtmlResponse(buildPrintableHtml(company, table));
}
