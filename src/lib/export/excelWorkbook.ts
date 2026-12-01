import ExcelJS from "exceljs";
import type { CompanyExportHeader, ExportTable } from "./types";

const BRAND_BLUE = "2563EB";
const HEADER_BG = "EFF6FF";
const BORDER = "CBD5E1";

/** يبني ملف Excel منسّقًا (ترويسة الشركة + عنوان + جدول + ملخص) صالح لفتحه في Excel. */
export async function buildExcelBuffer(company: CompanyExportHeader, table: ExportTable): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Makhzani";
  wb.created = new Date();

  const ws = wb.addWorksheet(table.title.slice(0, 31) || "تقرير", {
    views: [{ rightToLeft: true }],
    properties: { defaultRowHeight: 20 },
  });

  const colCount = Math.max(table.columns.length, 2);

  ws.mergeCells(1, 1, 1, colCount);
  const companyCell = ws.getCell(1, 1);
  companyCell.value = company.name;
  companyCell.font = { name: "Arial", size: 16, bold: true, color: { argb: `FF${BRAND_BLUE}` } };
  companyCell.alignment = { horizontal: "right", vertical: "middle" };

  ws.mergeCells(2, 1, 2, colCount);
  const titleCell = ws.getCell(2, 1);
  titleCell.value = table.title;
  titleCell.font = { name: "Arial", size: 13, bold: true };
  titleCell.alignment = { horizontal: "right", vertical: "middle" };

  let rowIdx = 3;
  if (table.subtitle) {
    ws.mergeCells(rowIdx, 1, rowIdx, colCount);
    const sub = ws.getCell(rowIdx, 1);
    sub.value = table.subtitle;
    sub.font = { name: "Arial", size: 10, color: { argb: "FF64748B" } };
    sub.alignment = { horizontal: "right" };
    rowIdx++;
  }

  if (table.meta?.length) {
    for (const m of table.meta) {
      ws.mergeCells(rowIdx, 1, rowIdx, colCount);
      const cell = ws.getCell(rowIdx, 1);
      cell.value = `${m.label}: ${m.value}`;
      cell.font = { name: "Arial", size: 10 };
      cell.alignment = { horizontal: "right" };
      rowIdx++;
    }
  }

  rowIdx++;
  const headerRow = ws.getRow(rowIdx);
  table.columns.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.header;
    cell.font = { name: "Arial", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${BRAND_BLUE}` } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = {
      top: { style: "thin", color: { argb: `FF${BORDER}` } },
      bottom: { style: "thin", color: { argb: `FF${BORDER}` } },
      left: { style: "thin", color: { argb: `FF${BORDER}` } },
      right: { style: "thin", color: { argb: `FF${BORDER}` } },
    };
    ws.getColumn(i + 1).width = col.width ?? 18;
  });
  headerRow.height = 24;
  rowIdx++;

  for (const dataRow of table.rows) {
    const row = ws.getRow(rowIdx);
    table.columns.forEach((col, i) => {
      const cell = row.getCell(i + 1);
      cell.value = dataRow[col.key] ?? "";
      cell.font = { name: "Arial", size: 10 };
      cell.alignment = { horizontal: col.align ?? "right", vertical: "middle" };
      cell.border = {
        top: { style: "thin", color: { argb: `FF${BORDER}` } },
        bottom: { style: "thin", color: { argb: `FF${BORDER}` } },
        left: { style: "thin", color: { argb: `FF${BORDER}` } },
        right: { style: "thin", color: { argb: `FF${BORDER}` } },
      };
      if (rowIdx % 2 === 0) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${HEADER_BG}` } };
      }
    });
    rowIdx++;
  }

  if (table.summary?.length) {
    rowIdx++;
    for (const s of table.summary) {
      ws.mergeCells(rowIdx, 1, rowIdx, Math.max(colCount - 1, 1));
      const labelCell = ws.getCell(rowIdx, 1);
      labelCell.value = s.label;
      labelCell.font = { name: "Arial", size: 11, bold: true };
      labelCell.alignment = { horizontal: "right" };
      const valueCell = ws.getCell(rowIdx, colCount);
      valueCell.value = s.value;
      valueCell.font = { name: "Arial", size: 11, bold: true, color: { argb: `FF${BRAND_BLUE}` } };
      valueCell.alignment = { horizontal: "center" };
      rowIdx++;
    }
  }

  if (table.footerNote) {
    rowIdx++;
    ws.mergeCells(rowIdx, 1, rowIdx, colCount);
    const foot = ws.getCell(rowIdx, 1);
    foot.value = table.footerNote;
    foot.font = { name: "Arial", size: 9, italic: true, color: { argb: "FF64748B" } };
    foot.alignment = { horizontal: "right" };
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export function excelResponse(filename: string, buffer: Buffer) {
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  });
}
