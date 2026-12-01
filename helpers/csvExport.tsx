// Builds a CSV that opens correctly in Excel and Google Sheets, and downloads it.
// Cells starting with = + - @ are prefixed with an apostrophe so a spreadsheet never runs them as formulas.
const cell = (v: string | number): string => {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const toCsv = (header: string[], rows: (string | number)[][]): string =>
  [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");

export const downloadCsv = (filename: string, csv: string) => {
  // the BOM makes Excel read names with accents correctly
  const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
