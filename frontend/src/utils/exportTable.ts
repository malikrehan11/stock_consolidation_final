import { ColumnDef, ColumnKey, Stock } from "../types/scanner";

export function formatIndianPrice(value: number): string {
  return value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

export function formatVolumeDisplay(stock: Stock): string {
  if (typeof stock.volume === "number" && !Number.isNaN(stock.volume)) {
    return stock.volume.toLocaleString("en-IN");
  }
  return `${stock.volume_ratio.toFixed(2)}x`;
}

export function getStockName(stock: Stock): string {
  return stock.name || stock.company_name || `${stock.symbol} Ltd`;
}

function getCellExportValue(stock: Stock, key: ColumnKey, index: number): string {
  switch (key) {
    case "sr":
      return String(index + 1);
    case "priority":
      return stock.priority || "P3 Standard";
    case "stock_name":
      return getStockName(stock);
    case "symbol":
      return stock.symbol;
    case "sector":
      return stock.sector || "Core Watchlist";
    case "close":
      return formatIndianPrice(stock.price);
    case "pct_change":
      return `${stock.pct_change}%`;
    case "volume":
      return formatVolumeDisplay(stock);
    case "ma_spread":
      return typeof stock.ma_spread_pct === "number"
        ? `${stock.ma_spread_pct >= 0 ? "+" : ""}${stock.ma_spread_pct.toFixed(2)}%`
        : "0.00%";
    case "score":
      return String(stock.score);
    case "range_pct":
      return `${stock.bb_width_pct.toFixed(2)}%`;
    case "signal":
      return stock.ma_status && stock.ma_status !== "NEUTRAL"
        ? `${stock.ma_status} (${stock.timeframe || "5m"})`
        : stock.cross_status;
  }
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function escapeHtmlCell(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function copyStocksToClipboard(
  stocks: Stock[],
  visibleCols: ColumnDef[]
): Promise<boolean> {
  const header = visibleCols.map((c) => c.label).join("\t");
  const rows = stocks.map((stock, idx) =>
    visibleCols.map((col) => getCellExportValue(stock, col.key, idx)).join("\t")
  );
  const tsv = [header, ...rows].join("\n");

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(tsv);
    return true;
  }

  const textarea = document.createElement("textarea");
  textarea.value = tsv;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(textarea);
  return ok;
}

export function exportStocksCsv(stocks: Stock[], visibleCols: ColumnDef[]) {
  const header = visibleCols.map((c) => escapeCsvCell(c.label)).join(",");
  const rows = stocks.map((stock, idx) =>
    visibleCols
      .map((col) => escapeCsvCell(getCellExportValue(stock, col.key, idx)))
      .join(",")
  );
  const csvContent = "\uFEFF" + [header, ...rows].join("\r\n");
  triggerDownload(
    new Blob([csvContent], { type: "text/csv;charset=utf-8;" }),
    "consolidation-scanner-stocks.csv"
  );
}

export function exportStocksExcel(stocks: Stock[], visibleCols: ColumnDef[]) {
  const headerCells = visibleCols
    .map((c) => `<th>${escapeHtmlCell(c.label)}</th>`)
    .join("");
  const bodyRows = stocks
    .map((stock, idx) => {
      const cells = visibleCols
        .map((col) => `<td>${escapeHtmlCell(getCellExportValue(stock, col.key, idx))}</td>`)
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
<table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table>
</body>
</html>`;

  triggerDownload(
    new Blob([html], { type: "application/vnd.ms-excel;charset=utf-8;" }),
    "consolidation-scanner-stocks.xls"
  );
}
