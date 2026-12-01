export type ExportColumn = {
  key: string;
  header: string;
  align?: "right" | "left" | "center";
  width?: number;
};

export type ExportTable = {
  title: string;
  subtitle?: string;
  meta?: Array<{ label: string; value: string }>;
  columns: ExportColumn[];
  rows: Record<string, string | number>[];
  footerNote?: string;
  summary?: Array<{ label: string; value: string }>;
};

export type CompanyExportHeader = {
  name: string;
  phone?: string | null;
  email?: string | null;
  currencySymbol?: string;
};
