import { useMemo, useState } from "react";
import { SectorSummary } from "../types/scanner";
import { ActivityIcon, TrendingUpIcon } from "./Icons";

interface SectorPerformanceSectionProps {
  sectors: SectorSummary[];
  selectedSector: string;
  onSelectSector: (sector: string) => void;
  onSelectStock: (symbol: string) => void;
}

const SHORT_SECTOR_LABELS: Record<string, string> = {
  "Energy & Conglomerate": "Energy & Conglom.",
  "Banking & Financial Services": "Banking & Fin. Services",
  "Consumer & FMCG": "Consumer & FMCG",
  "Consumer & Tech": "Consumer & Tech",
  "Power & Renewables": "Power & Renewables",
  "Media & Entertainment": "Media & Ent.",
  "ETF & Commodities": "ETF & Commodities",
};

export default function SectorPerformanceSection({
  sectors,
  selectedSector,
  onSelectSector,
  onSelectStock,
}: SectorPerformanceSectionProps) {
  const [hoveredSector, setHoveredSector] = useState<SectorSummary | null>(null);

  const maxAbsPct = useMemo(() => {
    const vals = sectors.map((s) => Math.abs(s.avg_change_pct));
    return Math.max(0.5, ...vals);
  }, [sectors]);

  if (sectors.length === 0) return null;

  return (
    <section
      aria-label="Today's Sector Performance"
      className="rounded-lg border border-[#DCE4F0] bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE4F0] pb-3">
        <div className="flex items-center gap-2.5">
          <ActivityIcon className="h-[18px] w-[18px] text-[#1D4ED8]" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#0B1F44] sm:text-sm">
            TODAY&apos;S SECTOR PERFORMANCE
          </h2>
          <span className="rounded border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-semibold text-[#1D4ED8]">
            {sectors.length} {sectors.length === 1 ? "Sector" : "Active Sectors"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {selectedSector !== "ALL" && (
            <button
              type="button"
              onClick={() => onSelectSector("ALL")}
              className="rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1 text-xs font-semibold text-[#1D4ED8] transition hover:bg-[#DBEAFE] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              All Sectors (Reset)
            </button>
          )}
        </div>
      </div>

      {/* Leaderboard Cards (5 Sectors Ranked Live) */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {sectors.map((item, rank) => {
          const isPositive = item.avg_change_pct >= 0;
          const isSelected = selectedSector === item.sector;

          return (
            <div
              key={item.sector}
              onClick={() => onSelectSector(isSelected ? "ALL" : item.sector)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectSector(isSelected ? "ALL" : item.sector);
                }
              }}
              className={`flex cursor-pointer flex-col justify-between rounded-lg border p-3.5 text-left transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                isSelected
                  ? "border-[#1D4ED8] bg-[#EFF6FF] ring-1 ring-[#1D4ED8]/25"
                  : "border-[#DCE4F0] bg-[#F8FAFC] hover:border-[#BFDBFE] hover:bg-[#F1F6FD]"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Rank #{rank + 1}
                  </span>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                      isPositive
                        ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                        : "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                    }`}
                  >
                    {isPositive ? "+" : ""}
                    {item.avg_change_pct.toFixed(2)}%
                  </span>
                </div>

                <h3 className="mt-1.5 line-clamp-2 text-xs font-bold leading-snug text-[#0B1F44]">
                  {item.sector}
                </h3>
              </div>

              <div className="mt-3 space-y-1.5 border-t border-[#DCE4F0] pt-2.5 text-[11px] tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Breadth</span>
                  <span className="font-semibold">
                    <span className="text-[#047857]">{item.advancers} ▲</span>
                    <span className="mx-1 text-slate-300">/</span>
                    <span className="text-[#B91C1C]">{item.decliners} ▼</span>
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-500">5m–15m Cross</span>
                  <span className="rounded bg-[#EFF6FF] px-1.5 py-0.2 font-semibold text-[#1D4ED8]">
                    {item.crossover_count} active
                  </span>
                </div>

                {item.top_gainer && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Top</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectStock(item.top_gainer!.symbol);
                      }}
                      className="font-semibold text-[#1D4ED8] hover:underline focus:outline-none"
                    >
                      {item.top_gainer.symbol}{" "}
                      <span
                        className={
                          item.top_gainer.pct_change >= 0 ? "text-[#047857]" : "text-[#B91C1C]"
                        }
                      >
                        ({item.top_gainer.pct_change >= 0 ? "+" : ""}
                        {item.top_gainer.pct_change}%)
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Sector Performance Bar Graph (0% Center Baseline, Hover Tooltip) */}
      <div className="mt-4 rounded-lg border border-[#DCE4F0] bg-[#F8FAFC] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUpIcon className="h-4 w-4 text-[#1D4ED8]" />
            <span className="text-xs font-bold uppercase tracking-wider text-[#0B1F44]">
              Intraday Sector Performance Graph (% Change)
            </span>
          </div>

          {hoveredSector ? (
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-[#DCE4F0] bg-white px-3 py-1 text-[11px] tabular-nums shadow-sm">
              <span className="font-bold text-[#0B1F44]">{hoveredSector.sector}</span>
              <span
                className={`font-bold ${
                  hoveredSector.avg_change_pct >= 0 ? "text-[#047857]" : "text-[#B91C1C]"
                }`}
              >
                {hoveredSector.avg_change_pct >= 0 ? "+" : ""}
                {hoveredSector.avg_change_pct.toFixed(2)}%
              </span>
              {hoveredSector.top_gainer && (
                <span className="text-slate-600">
                  Top Gainer: <strong>{hoveredSector.top_gainer.symbol}</strong> (
                  {hoveredSector.top_gainer.pct_change >= 0 ? "+" : ""}
                  {hoveredSector.top_gainer.pct_change}%)
                </span>
              )}
            </div>
          ) : (
            <span className="text-[11px] text-slate-500">
              Hover a bar for details • Click a sector to filter table
            </span>
          )}
        </div>

        <div className="space-y-2.5">
          {sectors.map((item) => {
            const isPositive = item.avg_change_pct >= 0;
            const widthPct = Math.max(4, (Math.abs(item.avg_change_pct) / maxAbsPct) * 50);
            const isSelected = selectedSector === item.sector;

            return (
              <div
                key={item.sector}
                onMouseEnter={() => setHoveredSector(item)}
                onMouseLeave={() => setHoveredSector(null)}
                onClick={() => onSelectSector(isSelected ? "ALL" : item.sector)}
                className={`grid cursor-pointer grid-cols-12 items-center gap-2 rounded-md px-2 py-1.5 transition ${
                  isSelected ? "bg-[#EFF6FF]" : "hover:bg-white"
                }`}
              >
                <div className="col-span-4 truncate text-xs font-semibold text-slate-700 sm:col-span-3">
                  {SHORT_SECTOR_LABELS[item.sector] || item.sector}
                </div>

                {/* Diverging Bar Track Centered at 0% */}
                <div className="col-span-6 relative h-5 rounded bg-slate-200/70 sm:col-span-7">
                  {/* 0% Center Reference Line */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 left-1/2 z-10 w-px bg-slate-400"
                  />

                  {isPositive ? (
                    <div
                      style={{ left: "50%", width: `${widthPct}%` }}
                      className="absolute inset-y-1 rounded-r bg-[#10B981] transition-all duration-300"
                    />
                  ) : (
                    <div
                      style={{ left: `${50 - widthPct}%`, width: `${widthPct}%` }}
                      className="absolute inset-y-1 rounded-l bg-[#F43F5E] transition-all duration-300"
                    />
                  )}
                </div>

                <div
                  className={`col-span-2 text-right text-xs font-bold tabular-nums ${
                    isPositive ? "text-[#047857]" : "text-[#B91C1C]"
                  }`}
                >
                  {isPositive ? "+" : ""}
                  {item.avg_change_pct.toFixed(2)}%
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-2 grid grid-cols-12 text-[10px] font-medium tabular-nums text-slate-400">
          <div className="col-span-4 sm:col-span-3" />
          <div className="col-span-6 flex justify-between px-1 sm:col-span-7">
            <span>-{maxAbsPct.toFixed(2)}%</span>
            <span>0%</span>
            <span>+{maxAbsPct.toFixed(2)}%</span>
          </div>
          <div className="col-span-2" />
        </div>
      </div>
    </section>
  );
}
