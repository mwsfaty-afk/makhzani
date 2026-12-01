import type { CompanyExportHeader, ExportTable } from "./types";

function escapeHtml(value: string | number) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * صفحة HTML جاهزة للطباعة/حفظ كـ PDF — RTL كاملة مع خط Tajawal.
 * تُفتح في المتصفح وتستدعي window.print() تلقائيًا.
 */
export function buildPrintableHtml(company: CompanyExportHeader, table: ExportTable): string {
  const printedAt = new Date().toLocaleString("ar-EG");
  const metaHtml =
    table.meta
      ?.map(
        (m) =>
          `<div class="meta-item"><span class="meta-label">${escapeHtml(m.label)}</span><span>${escapeHtml(m.value)}</span></div>`,
      )
      .join("") ?? "";

  const summaryHtml =
    table.summary
      ?.map(
        (s) =>
          `<div class="summary-row"><span>${escapeHtml(s.label)}</span><strong>${escapeHtml(s.value)}</strong></div>`,
      )
      .join("") ?? "";

  const headCells = table.columns.map((c) => `<th>${escapeHtml(c.header)}</th>`).join("");
  const bodyRows = table.rows
    .map((row) => {
      const cells = table.columns
        .map((c) => `<td class="align-${c.align ?? "right"}">${escapeHtml(row[c.key] ?? "")}</td>`)
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(table.title)} — ${escapeHtml(company.name)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700&display=swap" rel="stylesheet" />
  <style>
    :root { --brand: #2563eb; --muted: #64748b; --border: #e2e8f0; --bg: #f8fafc; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: "Tajawal", sans-serif;
      color: #0f172a;
      background: white;
      direction: rtl;
    }
    .toolbar {
      display: flex;
      gap: 8px;
      margin-bottom: 16px;
      position: sticky;
      top: 0;
      background: white;
      padding: 8px 0;
      z-index: 10;
    }
    .toolbar button {
      font-family: inherit;
      border: 1px solid var(--border);
      background: var(--brand);
      color: white;
      border-radius: 8px;
      padding: 8px 14px;
      cursor: pointer;
      font-weight: 600;
    }
    .toolbar button.secondary { background: white; color: #0f172a; }
    .sheet {
      max-width: 980px;
      margin: 0 auto;
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
    }
    .header {
      background: linear-gradient(135deg, #2563eb, #7c3aed);
      color: white;
      padding: 20px 24px;
    }
    .header h1 { margin: 0; font-size: 22px; }
    .header p { margin: 6px 0 0; opacity: 0.9; font-size: 13px; }
    .body { padding: 20px 24px 28px; }
    .title { margin: 0 0 4px; font-size: 18px; }
    .subtitle { margin: 0 0 12px; color: var(--muted); font-size: 13px; }
    .meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; margin-bottom: 16px; }
    .meta-item { background: var(--bg); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-size: 13px; }
    .meta-label { display: block; color: var(--muted); font-size: 11px; margin-bottom: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { border: 1px solid var(--border); padding: 8px 10px; }
    th { background: #eff6ff; color: #1e3a8a; font-weight: 700; }
    tr:nth-child(even) td { background: #f8fafc; }
    .align-center { text-align: center; }
    .align-left { text-align: left; }
    .align-right { text-align: right; }
    .summary { margin-top: 16px; display: grid; gap: 6px; max-width: 360px; margin-inline-start: auto; }
    .summary-row { display: flex; justify-content: space-between; gap: 16px; padding: 8px 10px; background: var(--bg); border-radius: 8px; border: 1px solid var(--border); }
    .footer { margin-top: 18px; color: var(--muted); font-size: 11px; }
    @media print {
      .toolbar { display: none !important; }
      body { padding: 0; }
      .sheet { border: none; border-radius: 0; }
      .header { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      th, tr:nth-child(even) td, .meta-item, .summary-row {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button type="button" onclick="window.print()">طباعة / حفظ PDF</button>
    <button type="button" class="secondary" onclick="window.close()">إغلاق</button>
  </div>
  <div class="sheet">
    <div class="header">
      <h1>${escapeHtml(company.name)}</h1>
      <p>
        ${company.phone ? `هاتف: ${escapeHtml(company.phone)} · ` : ""}
        ${company.email ? `بريد: ${escapeHtml(company.email)} · ` : ""}
        طُبع في ${escapeHtml(printedAt)}
      </p>
    </div>
    <div class="body">
      <h2 class="title">${escapeHtml(table.title)}</h2>
      ${table.subtitle ? `<p class="subtitle">${escapeHtml(table.subtitle)}</p>` : ""}
      ${metaHtml ? `<div class="meta">${metaHtml}</div>` : ""}
      <table>
        <thead><tr>${headCells}</tr></thead>
        <tbody>${bodyRows || `<tr><td colspan="${table.columns.length}" style="text-align:center;color:#64748b">لا توجد بيانات</td></tr>`}</tbody>
      </table>
      ${summaryHtml ? `<div class="summary">${summaryHtml}</div>` : ""}
      ${table.footerNote ? `<p class="footer">${escapeHtml(table.footerNote)}</p>` : ""}
      <p class="footer">تم الإنشاء عبر مخزني (Makhzani)</p>
    </div>
  </div>
  <script>
    window.addEventListener("load", function () {
      setTimeout(function () { window.print(); }, 400);
    });
  </script>
</body>
</html>`;
}

export function pdfHtmlResponse(html: string) {
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
