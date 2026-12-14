import { useEffect, useMemo, useRef, useState } from "react";
import {
  ColumnDef,
  ColumnKey,
  PriorityLevel,
  SectorSummary,
  SortDirection,
  Stock,
} from "../types/scanner";
import {
  copyStocksToClipboard,
  exportStocksCsv,
  exportStocksExcel,
  formatIndianPrice,
  formatVolumeDisplay,
  getStockName,
} from "../utils/exportTable";
import {
  ActivityIcon,
  CheckIcon,
  ChevronDownIcon,
  ColumnsIcon,
  CopyIcon,
  DownloadIcon,
  SearchIcon,
  SlidersIcon,
  SortArrowsIcon,
  TrendingUpIcon,
} from "./Icons";

export const ALL_COLUMNS: ColumnDef[] = [
  { key: "sr", label: "Sr.", align: "left", sortable: true },
  { key: "priority", label: "Priority", align: "left", sortable: true },
  { key: "stock_name", label: "Name", align: "left", sortable: true },
  { key: "symbol", label: "Symbol", align: "left", sortable: true },
  { key: "sector", label: "Sector", align: "left", sortable: true },
  { key: "close", label: "Close", align: "right", sortable: true },
  { key: "pct_change", label: "% Change", align: "right", sortable: true },
  { key: "volume", label: "Volume", align: "right", sortable: true },
  { key: "ma_spread", label: "MA Spread %", align: "right", sortable: true },
  { key: "range_pct", label: "Range %", align: "right", sortable: true },
  { key: "score", label: "Score", align: "right", sortable: true },
  { key: "signal", label: "Signal", align: "left", sortable: true },
];

const DEFAULT_VISIBLE_COLUMNS: ColumnKey[] = [
  "sr",
  "priority",
  "stock_name",
  "symbol",
  "sector",
  "close",
  "pct_change",
  "volume",
  "ma_spread",
  "range_pct",
  "score",
  "signal",
];

const PRIORITY_FILTER_OPTIONS: ("ALL" | PriorityLevel)[] = [
  "ALL",
  "P1 High",
  "P2 Medium",
  "P3 Standard",
];

export type IntradayMaFilter = "ALL" | "LIVE_BULLISH_CROSS" | "APPROACHING_BULLISH" | "BULLISH_ONLY";

interface ScreenerTableProps {
  stocks: Stock[];
  sectorsSummary: SectorSummary[];
  activeTimeframe: string;
  selectedSymbol: string | null;
  onSelectStock: (symbol: string) => void;
  minScore: number;
  onMinScoreChange: (score: number) => void;
  crossFilter: string;
  onCrossFilterChange: (status: string) => void;
  sectorFilter: string;
  onSectorFilterChange: (sector: string) => void;
  priorityFilter: string;
  onPriorityFilterChange: (priority: string) => void;
  onCyclePriority: (symbol: string, currentPriority: string) => void;
  intradayFilter: IntradayMaFilter;
  refreshIntervalSec: number;
  onRefreshIntervalChange: (sec: number) => void;
}

function getPriorityRank(priority?: string): number {
  if (priority === "P1 High") return 1;
  if (priority === "P2 Medium") return 2;
  return 3;
}

function getSortValue(
  stock: Stock,
  key: ColumnKey,
  originalIndex: number,
  sectorRankMap: Record<string, number>
): string | number {
  switch (key) {
    case "sr":
      return originalIndex;
    case "priority":
      return getPriorityRank(stock.priority);
    case "stock_name":
      return getStockName(stock).toLowerCase();
    case "symbol":
      return stock.symbol.toLowerCase();
    case "sector":
      return sectorRankMap[stock.sector || ""] ?? 99;
    case "close":
      return stock.price;
    case "pct_change":
      return stock.pct_change;
    case "volume":
      return typeof stock.volume === "number" ? stock.volume : stock.volume_ratio;
    case "ma_spread":
      return typeof stock.ma_spread_pct === "number" ? stock.ma_spread_pct : 0;
    case "range_pct":
      return stock.bb_width_pct;
    case "score":
      return stock.score;
    case "signal":
      return (stock.ma_status || stock.cross_status).toLowerCase();
  }
}

function renderMaSignalBadge(stock: Stock, fallbackTf: string) {
  const tfLabel = (stock.timeframe || fallbackTf).toUpperCase();
  const status = stock.ma_status;

  if (status === "LIVE_BULLISH_CROSS") {
    return (
      <span
        title={stock.explanation}
        className="inline-flex items-center gap-1 rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-bold text-[#047857]"
      >
        <TrendingUpIcon className="h-3.5 w-3.5" />
        LIVE {tfLabel} CROSS
      </span>
    );
  }
  if (status === "APPROACHING_BULLISH") {
    return (
      <span
        title={stock.explanation}
        className="inline-flex items-center gap-1 rounded border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-bold text-[#1D4ED8]"
      >
        APPROACHING {tfLabel} CROSS
      </span>
    );
  }
  if (status === "LIVE_BEARISH_CROSS") {
    return (
      <span
        title={stock.explanation}
        className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C]"
      >
        BEAR {tfLabel} CROSS
      </span>
    );
  }
  if (status === "APPROACHING_BEARISH") {
    return (
      <span
        title={stock.explanation}
        className="inline-flex items-center rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-medium text-[#B91C1C]"
      >
        BEAR CONVERGING
      </span>
    );
  }

  if (stock.cross_status === "Crossed") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#047857]">
        <CheckIcon className="h-3.5 w-3.5" />
        Crossed
      </span>
    );
  }

  if (stock.cross_status === "Imminent" || stock.cross_status === "Approaching") {
    return (
      <span
        title={stock.explanation}
        className="inline-flex items-center rounded border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-medium text-[#1D4ED8]"
      >
        {stock.market_eta}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded border border-[#DCE4F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-slate-600">
      Consolidating
    </span>
  );
}

export default function ScreenerTable({
  stocks,
  sectorsSummary,
  activeTimeframe,
  selectedSymbol,
  onSelectStock,
  minScore,
  onMinScoreChange,
  crossFilter,
  onCrossFilterChange,
  sectorFilter,
  onSectorFilterChange,
  priorityFilter,
  onPriorityFilterChange,
  onCyclePriority,
  intradayFilter,
  refreshIntervalSec,
  onRefreshIntervalChange,
}: ScreenerTableProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleKeys, setVisibleKeys] = useState<ColumnKey[]>(DEFAULT_VISIBLE_COLUMNS);
  const [sortKey, setSortKey] = useState<ColumnKey | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [openMenu, setOpenMenu] = useState<"columns" | "settings" | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const sectorRankMap = useMemo(() => {
    const map: Record<string, number> = {};
    sectorsSummary.forEach((s, idx) => {
      map[s.sector] = idx;
    });
    return map;
  }, [sectorsSummary]);

  const sectorFilterOptions = useMemo(() => {
    const seen = new Set<string>();
    for (const sec of sectorsSummary) {
      if (sec.sector) seen.add(sec.sector);
    }
    for (const s of stocks) {
      if (s.sector) seen.add(s.sector);
    }
    return ["ALL", ...Array.from(seen)];
  }, [sectorsSummary, stocks]);

  const visibleColumns = useMemo(
    () => ALL_COLUMNS.filter((col) => visibleKeys.includes(col.key)),
    [visibleKeys]
  );

  const filteredStocks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stocks.filter((stock) => {
      if (minScore > 0 && stock.score < minScore) return false;
      if (crossFilter !== "ALL" && stock.cross_status !== crossFilter) return false;
      if (sectorFilter !== "ALL" && (stock.sector || "Core Watchlist") !== sectorFilter) {
        return false;
      }
      if (priorityFilter !== "ALL" && (stock.priority || "P3 Standard") !== priorityFilter) {
        return false;
      }

      if (intradayFilter === "LIVE_BULLISH_CROSS" && stock.ma_status !== "LIVE_BULLISH_CROSS") {
        return false;
      }
      if (intradayFilter === "APPROACHING_BULLISH" && stock.ma_status !== "APPROACHING_BULLISH") {
        return false;
      }
      if (
        intradayFilter === "BULLISH_ONLY" &&
        stock.ma_status !== "LIVE_BULLISH_CROSS" &&
        stock.ma_status !== "APPROACHING_BULLISH"
      ) {
        return false;
      }

      if (!q) return true;
      const name = getStockName(stock).toLowerCase();
      const sector = (stock.sector || "").toLowerCase();
      return (
        stock.symbol.toLowerCase().includes(q) ||
        name.includes(q) ||
        sector.includes(q)
      );
    });
  }, [
    stocks,
    searchQuery,
    minScore,
    crossFilter,
    sectorFilter,
    priorityFilter,
    intradayFilter,
  ]);

  const sortedStocks = useMemo(() => {
    if (!sortKey) return filteredStocks;
    return filteredStocks
      .map((item, idx) => ({ item, idx }))
      .sort((a, b) => {
        const valA = getSortValue(a.item, sortKey, a.idx, sectorRankMap);
        const valB = getSortValue(b.item, sortKey, b.idx, sectorRankMap);
        if (valA < valB) return sortDirection === "asc" ? -1 : 1;
        if (valA > valB) return sortDirection === "asc" ? 1 : -1;
        return a.idx - b.idx;
      })
      .map((entry) => entry.item);
  }, [filteredStocks, sortKey, sortDirection, sectorRankMap]);

  const handleSort = (key: ColumnKey) => {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection(
        key === "stock_name" ||
          key === "symbol" ||
          key === "sr" ||
          key === "priority" ||
          key === "sector"
          ? "asc"
          : "desc"
      );
    }
  };

  const toggleColumn = (key: ColumnKey) => {
    setVisibleKeys((prev) => {
      if (prev.includes(key)) {
        if (prev.length <= 2) return prev;
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const handleCopy = async () => {
    try {
      await copyStocksToClipboard(sortedStocks, visibleColumns);
      setCopyFeedback("Copied to clipboard");
    } catch {
      setCopyFeedback("Copy failed");
    }
    setTimeout(() => setCopyFeedback(null), 1800);
  };

  return (
    <section aria-label="Screener results">
      {/* Section Header + Match Count */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <ActivityIcon className="h-[18px] w-[18px] text-[#1D4ED8]" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#0B1F44]">
            Screened Equities ({activeTimeframe.toUpperCase()})
          </h2>
          <span className="inline-flex items-center rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#1D4ED8]">
            {sortedStocks.length} {sortedStocks.length === 1 ? "instrument" : "instruments"}
            {sortedStocks.length !== stocks.length && ` of ${stocks.length}`}
          </span>
        </div>

        {copyFeedback && (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-semibold text-[#047857]">
            <CheckIcon className="h-3.5 w-3.5" />
            {copyFeedback}
          </span>
        )}
      </div>

      {/* Institutional White Card & Table */}
      <div className="overflow-hidden rounded-lg border border-[#DCE4F0] bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        {/* Screener Action Toolbar */}
        <div
          ref={toolbarRef}
          className="relative flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE4F0] bg-white px-4 py-3"
        >
          {/* Left Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === "columns" ? null : "columns"))}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1E40AF] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <ColumnsIcon className="h-4 w-4" />
                <span>Customize columns</span>
              </button>

              {openMenu === "columns" && (
                <div className="absolute left-0 top-full z-30 mt-2 w-56 rounded-lg border border-[#DCE4F0] bg-white p-3 shadow-lg">
                  <div className="mb-2 flex items-center justify-between border-b border-[#DCE4F0] pb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1E3A8A]">
                      Visible Columns
                    </span>
                    <button
                      type="button"
                      onClick={() => setVisibleKeys(DEFAULT_VISIBLE_COLUMNS)}
                      className="text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                    >
                      Reset
                    </button>
                  </div>
                  <div className="space-y-1">
                    {ALL_COLUMNS.map((col) => {
                      const checked = visibleKeys.includes(col.key);
                      return (
                        <label
                          key={col.key}
                          className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-[#F1F6FD]"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleColumn(col.key)}
                            className="h-3.5 w-3.5 rounded border-[#DCE4F0] accent-[#1D4ED8]"
                          />
                          <span>{col.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE4F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-[#BFDBFE] hover:bg-[#F1F6FD] hover:text-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <CopyIcon className="h-4 w-4 text-[#64748B]" />
              <span>Copy</span>
            </button>

            <button
              type="button"
              onClick={() => exportStocksCsv(sortedStocks, visibleColumns)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE4F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-[#BFDBFE] hover:bg-[#F1F6FD] hover:text-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <DownloadIcon className="h-4 w-4 text-[#64748B]" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={() => exportStocksExcel(sortedStocks, visibleColumns)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE4F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-[#BFDBFE] hover:bg-[#F1F6FD] hover:text-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <DownloadIcon className="h-4 w-4 text-[#64748B]" />
              <span>Excel</span>
            </button>
          </div>

          {/* Right Search + Settings */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search symbol, name, sector"
                aria-label="Search stocks"
                className="w-52 rounded-md border border-[#DCE4F0] bg-[#F8FAFC] py-1.5 pl-9 pr-3 text-xs font-medium text-slate-800 placeholder:text-slate-400 transition focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 sm:w-60"
              />
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === "settings" ? null : "settings"))}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                  openMenu === "settings"
                    ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                    : "border-[#DCE4F0] bg-white text-slate-700 hover:border-[#BFDBFE] hover:bg-[#F1F6FD] hover:text-[#1D4ED8]"
                }`}
              >
                <SlidersIcon className="h-4 w-4 text-[#64748B]" />
                <span>Settings</span>
                <ChevronDownIcon className="h-3.5 w-3.5 text-[#64748B]" />
              </button>

              {openMenu === "settings" && (
                <div className="absolute right-0 top-full z-30 mt-2 w-64 rounded-lg border border-[#DCE4F0] bg-white p-3.5 shadow-lg">
                  <p className="mb-3 border-b border-[#DCE4F0] pb-2 text-[11px] font-semibold uppercase tracking-wider text-[#1E3A8A]">
                    Scan Filters &amp; Refresh
                  </p>

                  <div className="space-y-3 text-xs">
                    <div>
                      <div className="mb-1 flex items-center justify-between text-slate-700">
                        <span className="font-medium">Min Consolidation Score</span>
                        <span className="font-bold tabular-nums text-[#1D4ED8]">{minScore}+</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={85}
                        step={5}
                        value={minScore}
                        onChange={(e) => onMinScoreChange(Number(e.target.value))}
                        className="w-full accent-[#1D4ED8]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block font-medium text-slate-700">Signal Status</label>
                      <select
                        value={crossFilter}
                        onChange={(e) => onCrossFilterChange(e.target.value)}
                        className="w-full rounded-md border border-[#DCE4F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      >
                        <option value="ALL">All Scans</option>
                        <option value="Approaching">Approaching</option>
                        <option value="Crossed">Crossed</option>
                        <option value="Imminent">About to Cross</option>
                        <option value="No Cross">No Cross</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block font-medium text-slate-700">
                        Auto-Refresh Interval
                      </label>
                      <select
                        value={refreshIntervalSec}
                        onChange={(e) => onRefreshIntervalChange(Number(e.target.value))}
                        className="w-full rounded-md border border-[#DCE4F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      >
                        <option value={4}>Every 4 seconds</option>
                        <option value={15}>Every 15 seconds</option>
                        <option value={30}>Every 30 seconds</option>
                        <option value={0}>Paused (Manual only)</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sector & Priority Filter Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE4F0] bg-[#F8FAFC] px-4 py-2.5">
          {/* Sector Dropdown & Quick Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Sector
            </span>
            <select
              aria-label="Filter by sector"
              value={sectorFilter}
              onChange={(e) => onSectorFilterChange(e.target.value)}
              className="rounded-md border border-[#DCE4F0] bg-white px-2.5 py-1 text-xs font-semibold text-[#0B1F44] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              {sectorFilterOptions.map((sec) => (
                <option key={sec} value={sec}>
                  {sec === "ALL" ? "All Sectors" : sec}
                </option>
              ))}
            </select>
          </div>

          {/* Priority Pill Bar */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Priority
            </span>
            {PRIORITY_FILTER_OPTIONS.map((p) => {
              const active = priorityFilter === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => onPriorityFilterChange(p)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                    active
                      ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                      : "border-[#DCE4F0] bg-white text-slate-700 hover:border-[#BFDBFE] hover:text-[#1D4ED8]"
                  }`}
                >
                  {p === "ALL" ? "All Priorities" : p}
                </button>
              );
            })}
          </div>
        </div>

        {/* High-Density Institutional Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse whitespace-nowrap text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#DCE4F0] bg-[#EEF3FA] text-[11px] font-semibold uppercase tracking-wider text-[#1E3A8A]">
                {visibleColumns.map((col) => {
                  const isActive = sortKey === col.key;
                  const alignClass = col.align === "right" ? "text-right" : "text-left";
                  return (
                    <th
                      key={col.key}
                      className={`border-r border-[#DCE4F0] px-3.5 py-2.5 last:border-r-0 ${alignClass}`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSort(col.key)}
                        className={`group inline-flex items-center font-semibold uppercase tracking-wider transition-colors hover:text-[#1D4ED8] focus:outline-none ${
                          col.align === "right" ? "flex-row-reverse gap-1" : ""
                        }`}
                      >
                        <span>{col.label}</span>
                        <SortArrowsIcon active={isActive} direction={sortDirection} />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {sortedStocks.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length}
                    className="bg-white px-4 py-12 text-center text-sm text-slate-500"
                  >
                    No instruments match the current search or filter criteria.
                  </td>
                </tr>
              ) : (
                sortedStocks.map((stock, idx) => {
                  const isSelected = selectedSymbol === stock.symbol;
                  const isLiveBullish = stock.ma_status === "LIVE_BULLISH_CROSS";
                  const isApproachingBullish = stock.ma_status === "APPROACHING_BULLISH";
                  const zebraBg = idx % 2 === 0 ? "bg-white" : "bg-[#F8FAFC]";
                  const rowBg = isSelected
                    ? "bg-[#EFF6FF]"
                    : isLiveBullish
                    ? "bg-[#ECFDF5]/45"
                    : isApproachingBullish
                    ? "bg-[#EFF6FF]/45"
                    : zebraBg;
                  const isPositive = stock.pct_change >= 0;
                  const spread = stock.ma_spread_pct ?? 0;
                  const prio = stock.priority || "P3 Standard";

                  return (
                    <tr
                      key={stock.symbol}
                      className={`border-b border-[#DCE4F0] transition-colors last:border-b-0 hover:bg-[#F1F6FD] ${rowBg}`}
                    >
                      {visibleColumns.map((col) => {
                        const cellDivider = "border-r border-[#DCE4F0]/70 last:border-r-0";
                        switch (col.key) {
                          case "sr":
                            return (
                              <td
                                key={col.key}
                                className={`${cellDivider} px-3.5 py-2.5 tabular-nums text-slate-500`}
                              >
                                {idx + 1}
                              </td>
                            );

                          case "priority":
                            return (
                              <td key={col.key} className={`${cellDivider} px-3.5 py-2.5`}>
                                <button
                                  type="button"
                                  onClick={() => onCyclePriority(stock.symbol, prio)}
                                  title="Click to promote or cycle priority (P1 High / P2 Medium / P3 Standard)"
                                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                                    prio === "P1 High"
                                      ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
                                      : prio === "P2 Medium"
                                      ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                                      : "border-[#DCE4F0] bg-[#F8FAFC] text-slate-600 hover:border-[#BFDBFE]"
                                  }`}
                                >
                                  <svg
                                    viewBox="0 0 20 20"
                                    fill={prio === "P1 High" ? "currentColor" : "none"}
                                    stroke="currentColor"
                                    strokeWidth={1.6}
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  >
                                    <path d="M10 2.5l2.35 4.76 5.25.76-3.8 3.7.9 5.23L10 14.48l-4.7 2.47.9-5.23-3.8-3.7 5.25-.76L10 2.5z" />
                                  </svg>
                                  <span>{prio}</span>
                                </button>
                              </td>
                            );

                          case "stock_name":
                            return (
                              <td key={col.key} className={`${cellDivider} px-3.5 py-2.5`}>
                                <button
                                  type="button"
                                  onClick={() => onSelectStock(stock.symbol)}
                                  title={`Open ${activeTimeframe} chart for ${stock.symbol}`}
                                  className="text-left font-semibold text-[#1D4ED8] transition-colors hover:text-[#1E40AF] hover:underline focus:outline-none"
                                >
                                  {getStockName(stock)}
                                </button>
                              </td>
                            );

                          case "symbol":
                            return (
                              <td key={col.key} className={`${cellDivider} px-3.5 py-2.5`}>
                                <button
                                  type="button"
                                  onClick={() => onSelectStock(stock.symbol)}
                                  className="font-semibold uppercase tracking-wide text-[#0B1F44] transition-colors hover:text-[#1D4ED8] focus:outline-none"
                                >
                                  {stock.symbol}
                                </button>
                              </td>
                            );

                          case "sector":
                            return (
                              <td key={col.key} className={`${cellDivider} px-3.5 py-2.5`}>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSectorFilterChange(
                                      sectorFilter === (stock.sector || "Core Watchlist")
                                        ? "ALL"
                                        : stock.sector || "Core Watchlist"
                                    )
                                  }
                                  className="rounded border border-[#DCE4F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-slate-700 transition hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
                                >
                                  {stock.sector || "Core Watchlist"}
                                </button>
                              </td>
                            );

                          case "close":
                            return (
                              <td
                                key={col.key}
                                className={`${cellDivider} px-3.5 py-2.5 text-right font-semibold tabular-nums text-[#0B1F44]`}
                              >
                                {formatIndianPrice(stock.price)}
                              </td>
                            );

                          case "pct_change":
                            return (
                              <td
                                key={col.key}
                                className={`${cellDivider} px-3.5 py-2.5 text-right tabular-nums`}
                              >
                                <span
                                  className={`inline-block rounded border px-2 py-0.5 text-xs font-semibold ${
                                    isPositive
                                      ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                                      : "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                                  }`}
                                >
                                  {isPositive ? "+" : ""}
                                  {stock.pct_change}%
                                </span>
                              </td>
                            );

                          case "volume":
                            return (
                              <td
                                key={col.key}
                                title={
                                  typeof stock.volume === "number"
                                    ? `Volume: ${stock.volume.toLocaleString("en-IN")}`
                                    : "20d / 50d Volume Ratio"
                                }
                                className={`${cellDivider} px-3.5 py-2.5 text-right font-medium tabular-nums text-slate-700`}
                              >
                                {formatVolumeDisplay(stock)}
                              </td>
                            );

                          case "ma_spread":
                            return (
                              <td
                                key={col.key}
                                title={`Fast 9-EMA: ${stock.fast_ma ?? "—"} | Slow 21-EMA: ${
                                  stock.slow_ma ?? "—"
                                }`}
                                className={`${cellDivider} px-3.5 py-2.5 text-right font-semibold tabular-nums ${
                                  spread > 0
                                    ? "text-[#047857]"
                                    : stock.ma_status === "APPROACHING_BULLISH"
                                    ? "text-[#1D4ED8]"
                                    : "text-[#B91C1C]"
                                }`}
                              >
                                {spread >= 0 ? "+" : ""}
                                {spread.toFixed(2)}%
                              </td>
                            );

                          case "range_pct":
                            return (
                              <td
                                key={col.key}
                                title={stock.explanation}
                                className={`${cellDivider} px-3.5 py-2.5 text-right font-medium tabular-nums text-slate-700`}
                              >
                                <span>{stock.bb_width_pct.toFixed(2)}%</span>
                                <span className="ml-1.5 text-[11px] text-slate-500">
                                  ({stock.duration}b)
                                </span>
                              </td>
                            );

                          case "score":
                            return (
                              <td
                                key={col.key}
                                className={`${cellDivider} px-3.5 py-2.5 text-right tabular-nums`}
                              >
                                <span
                                  className={`inline-block rounded border px-2 py-0.5 text-xs font-bold ${
                                    stock.score >= 70
                                      ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                                      : stock.score >= 45
                                      ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
                                      : "border-[#DCE4F0] bg-[#F8FAFC] text-slate-700"
                                  }`}
                                >
                                  {stock.score}
                                </span>
                              </td>
                            );

                          case "signal":
                            return (
                              <td key={col.key} className={`${cellDivider} px-3.5 py-2.5`}>
                                {renderMaSignalBadge(stock, activeTimeframe)}
                              </td>
                            );
                        }
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
