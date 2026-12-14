import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { api } from "../services/api";
import StockChart from "../components/StockChart";
import ScreenerTable, { IntradayMaFilter } from "../components/ScreenerTable";
import SectorPerformanceSection from "../components/SectorPerformanceSection";
import { PriorityLevel, SectorSummary, Stock } from "../types/scanner";
import { formatIndianPrice } from "../utils/exportTable";
import {
  ActivityIcon,
  AlertTriangleIcon,
  LogOutIcon,
  RefreshIcon,
  ScannerBrandLogo,
  TrendingUpIcon,
} from "../components/Icons";

const SIGNAL_TABS = [
  { key: "ALL", label: "All Scans" },
  { key: "Approaching", label: "Approaching" },
  { key: "Crossed", label: "Crossed" },
  { key: "Imminent", label: "About to Cross" },
];

const PRIMARY_INTRADAY_TIMEFRAMES = [
  { value: "5m", label: "5m" },
  { value: "10m", label: "10m" },
  { value: "15m", label: "15m" },
];

const SECONDARY_TIMEFRAMES = [
  { value: "1h", label: "1H" },
  { value: "1d", label: "1D" },
];

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [stocks, setStocks] = useState<Stock[]>([]);
  const [sectorsSummary, setSectorsSummary] = useState<SectorSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dataMode, setDataMode] = useState<string>("");
  const [apiError, setApiError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>("");
  const [isMarketOpen, setIsMarketOpen] = useState<boolean>(false);

  const [activeTimeframe, setActiveTimeframe] = useState<string>("5m");
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [chartTimeframe, setChartTimeframe] = useState<string>("5m");
  const [chartData, setChartData] = useState<any[]>([]);
  const [chartMode, setChartMode] = useState<string>("");
  const [chartLoading, setChartLoading] = useState(false);

  const [minScore, setMinScore] = useState<number>(0);
  const [crossFilter, setCrossFilter] = useState<string>("ALL");
  const [sectorFilter, setSectorFilter] = useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [priorityOverrides, setPriorityOverrides] = useState<Record<string, PriorityLevel>>(() => {
    try {
      const saved = localStorage.getItem("customStockPriorities");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [intradayFilter, setIntradayFilter] = useState<IntradayMaFilter>("ALL");
  const [refreshIntervalSec, setRefreshIntervalSec] = useState<number>(4);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const checkMarketStatus = () => {
    const now = new Date();
    const utc = now.getTime() + now.getTimezoneOffset() * 60000;
    const istDate = new Date(utc + 3600000 * 5.5);
    const day = istDate.getDay();
    const timeInMinutes = istDate.getHours() * 60 + istDate.getMinutes();
    if (day === 0 || day === 6) return false;
    if (timeInMinutes < 555 || timeInMinutes >= 930) return false;
    return true;
  };

  const fetchScannerData = useCallback(
    (tf: string = activeTimeframe, showSpinner = false) => {
      const token = localStorage.getItem("token");
      if (!token) return;

      if (showSpinner) setIsRefreshing(true);
      api
        .getTop20(token, tf)
        .then((data) => {
          setStocks(data.stocks || []);
          setSectorsSummary(data.sectors_summary || []);
          setDataMode(data.data_mode);
          setApiError(data.error || null);
          setError("");
          setLoading(false);
          setLastUpdated(new Date().toLocaleTimeString());
        })
        .catch((err) => {
          setError(err.message);
          setLoading(false);
        })
        .finally(() => {
          setIsRefreshing(false);
        });
    },
    [activeTimeframe]
  );

  useEffect(() => {
    const marketOpen = checkMarketStatus();
    setIsMarketOpen(marketOpen);
    fetchScannerData(activeTimeframe);

    let intervalId: ReturnType<typeof setInterval> | undefined;
    if (marketOpen && refreshIntervalSec > 0) {
      intervalId = setInterval(
        () => fetchScannerData(activeTimeframe),
        refreshIntervalSec * 1000
      );
    }
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [fetchScannerData, refreshIntervalSec, activeTimeframe]);

  const fetchChart = async (symbol: string, tf: string) => {
    setChartLoading(true);
    const token = localStorage.getItem("token");
    if (!token) return;
    try {
      const res = await api.getCandles(token, symbol, tf);
      setChartData(res.data);
      setChartMode(res.mode);
    } catch (err) {
      console.error(err);
      setChartData([]);
      setChartMode("ERROR");
    } finally {
      setChartLoading(false);
    }
  };

  const handleOpenChart = (symbol: string) => {
    setSelectedSymbol(symbol);
    setChartTimeframe(activeTimeframe);
    fetchChart(symbol, activeTimeframe);
  };

  const handleTimeframeSelect = (tf: string) => {
    setActiveTimeframe(tf);
    fetchScannerData(tf, true);
    if (selectedSymbol) {
      setChartTimeframe(tf);
      fetchChart(selectedSymbol, tf);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const handleCyclePriority = useCallback((symbol: string, currentPriority: string) => {
    const nextPriority: PriorityLevel =
      currentPriority === "P1 High"
        ? "P2 Medium"
        : currentPriority === "P2 Medium"
        ? "P3 Standard"
        : "P1 High";

    setPriorityOverrides((prev) => {
      const updated = { ...prev, [symbol]: nextPriority };
      try {
        localStorage.setItem("customStockPriorities", JSON.stringify(updated));
      } catch {
        // Ignore storage quota errors
      }
      return updated;
    });
  }, []);

  const stocksWithPriority = useMemo(
    () =>
      stocks.map((s) => ({
        ...s,
        priority: priorityOverrides[s.symbol] || s.priority || "P3 Standard",
      })),
    [stocks, priorityOverrides]
  );

  const selectedStock = useMemo(
    () => stocksWithPriority.find((s) => s.symbol === selectedSymbol),
    [stocksWithPriority, selectedSymbol]
  );

  const signalCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: stocks.length,
      Approaching: 0,
      Crossed: 0,
      Imminent: 0,
    };
    for (const s of stocks) {
      if (s.cross_status in counts) {
        counts[s.cross_status] += 1;
      }
    }
    return counts;
  }, [stocks]);

  const radarSummary = useMemo(() => {
    const liveBullish = stocks.filter((s) => s.ma_status === "LIVE_BULLISH_CROSS");
    const approachingBullish = stocks.filter((s) => s.ma_status === "APPROACHING_BULLISH");
    const allSetups = [...liveBullish, ...approachingBullish];

    let visibleSetups = allSetups;
    if (intradayFilter === "LIVE_BULLISH_CROSS") visibleSetups = liveBullish;
    if (intradayFilter === "APPROACHING_BULLISH") visibleSetups = approachingBullish;

    return {
      liveBullishCount: liveBullish.length,
      approachingCount: approachingBullish.length,
      allSetupsCount: allSetups.length,
      featured: visibleSetups.slice(0, 6),
    };
  }, [stocks, intradayFilter]);

  return (
    <div className="institutional-dot-field relative flex min-h-screen flex-col bg-[#F4F7FB] text-slate-900">
      {/* Minimalist Bright Institutional White Top Navigation Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-md sm:px-6">
        <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-3 py-2 lg:py-0">
          {/* Left Side: Brand & Market Status */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-200/80 bg-gradient-to-br from-slate-50 to-emerald-50">
                <ScannerBrandLogo className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-sm font-bold tracking-tight text-slate-900 sm:text-base">
                  Consolidation Scanner
                </h1>
                <p className="hidden text-[11px] font-medium uppercase tracking-wider text-slate-500 sm:block">
                  LIVE INTRADAY 5M–15M TERMINAL
                </p>
              </div>
            </div>

            {isMarketOpen ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                MARKET OPEN
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200/80 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                MARKET CLOSED
              </span>
            )}

            {dataMode === "LIVE (PERSONAL USE ONLY)" ? (
              <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                UPSTOX LIVE
              </span>
            ) : dataMode === "NSE BACKUP (YFINANCE)" ? (
              <span
                title={apiError || "Serving real NSE backup quotes via Yahoo Finance"}
                className="hidden items-center gap-1.5 rounded-full border border-blue-200/80 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 sm:inline-flex"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                NSE BACKUP
              </span>
            ) : (
              dataMode && (
                <span
                  title={apiError || "Using fallback data"}
                  className="hidden items-center gap-1.5 rounded-full border border-slate-200/80 bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 sm:inline-flex"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                  SIMULATED FEED
                </span>
              )
            )}
          </div>

          {/* Right Side: Clean Utility Controls */}
          <div className="flex flex-wrap items-center gap-3">
            {lastUpdated && (
              <span className="hidden text-xs tabular-nums text-slate-400 md:inline">
                Updated {lastUpdated}
              </span>
            )}

            <button
              type="button"
              onClick={() => fetchScannerData(activeTimeframe, true)}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:opacity-60"
            >
              <RefreshIcon className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
              <span>{isRefreshing ? "Scanning..." : "Refresh"}</span>
            </button>

            <div className="hidden h-5 w-px bg-slate-200 sm:block" aria-hidden="true" />

            <div className="hidden items-center gap-2 sm:flex">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-800">
                {user?.full_name || user?.email}
              </span>
              {user?.role && (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                  {user.role}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            >
              <LogOutIcon className="h-4 w-4" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace Canvas */}
      <main className="relative flex-1 px-4 py-6 sm:px-6">
        {/* Subtle Background Watermark */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed bottom-14 right-8 z-0 select-none text-sm font-bold uppercase tracking-[0.25em] text-[#0F172A]/[0.045]"
        >
          Developed by RM
        </div>

        <div className="relative z-10 mx-auto max-w-7xl space-y-5">
          {/* Status alert banner if backup or fallback active */}
          {dataMode && dataMode !== "LIVE (PERSONAL USE ONLY)" && apiError && (
            <div className="flex items-center gap-2 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-2.5 text-xs font-medium text-[#1D4ED8]">
              <AlertTriangleIcon className="h-4 w-4 shrink-0" />
              <span>
                <strong className="font-semibold">
                  {dataMode === "NSE BACKUP (YFINANCE)" ? "NSE Backup Feed:" : "Feed Notice:"}
                </strong>{" "}
                {apiError}
              </span>
            </div>
          )}

          {/* Intraday Timeframe Lock Bar + Classic 4 Crossover Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DCE4F0] bg-white px-4 py-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            {/* Left: Primary Intraday Timeframe Pills (5m, 10m, 15m) + Secondary Higher TF (1H, 1D) */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#0B1F44]">
                Scan Timeframe
              </span>
              <div className="inline-flex flex-wrap items-center gap-1 rounded-md border border-[#DCE4F0] bg-[#F4F7FB] p-1">
                {PRIMARY_INTRADAY_TIMEFRAMES.map((tf) => {
                  const active = activeTimeframe === tf.value;
                  return (
                    <button
                      key={tf.value}
                      type="button"
                      onClick={() => handleTimeframeSelect(tf.value)}
                      className={`rounded px-3 py-1 text-xs font-bold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                        active
                          ? "bg-[#1D4ED8] text-white shadow-sm"
                          : "bg-white text-[#1E3A8A] border border-[#DCE4F0] hover:border-[#BFDBFE] hover:bg-[#EFF6FF]"
                      }`}
                    >
                      {tf.label}
                    </button>
                  );
                })}

                <span className="mx-1.5 border-l border-[#DCE4F0] pl-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Higher TF
                </span>

                {SECONDARY_TIMEFRAMES.map((tf) => {
                  const active = activeTimeframe === tf.value;
                  return (
                    <button
                      key={tf.value}
                      type="button"
                      onClick={() => handleTimeframeSelect(tf.value)}
                      className={`rounded px-2.5 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                        active
                          ? "bg-[#0B1F44] text-white shadow-sm"
                          : "text-slate-600 hover:bg-white hover:text-[#0B1F44]"
                      }`}
                    >
                      {tf.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Classic 4 Crossover Filters (All Scans, Approaching, Crossed, About to Cross) */}
            <div
              role="tablist"
              aria-label="Crossover scan filters"
              className="flex flex-wrap items-center gap-1.5"
            >
              {SIGNAL_TABS.map((tab) => {
                const active = crossFilter === tab.key;
                const count = signalCounts[tab.key] ?? 0;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCrossFilter(tab.key)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                      active
                        ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                        : "border-[#DCE4F0] bg-[#F8FAFC] text-slate-700 hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded px-1.5 py-0.2 text-[10px] font-bold tabular-nums ${
                        active
                          ? "bg-white/20 text-white"
                          : "border border-[#DCE4F0] bg-white text-slate-600"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Stock Candlestick Chart Panel */}
          {selectedSymbol && (
            <div>
              {chartLoading ? (
                <div className="flex h-[420px] items-center justify-center rounded-lg border border-[#DCE4F0] bg-white text-sm font-medium text-slate-500 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                  Loading {chartTimeframe} intraday chart data for {selectedSymbol}...
                </div>
              ) : (
                <StockChart
                  data={chartData}
                  symbol={selectedSymbol}
                  stock={selectedStock}
                  timeframe={chartTimeframe}
                  mode={chartMode}
                  isMarketOpen={isMarketOpen}
                  onTimeframeChange={(tf) => {
                    setChartTimeframe(tf);
                    fetchChart(selectedSymbol, tf);
                  }}
                  onClose={() => setSelectedSymbol(null)}
                />
              )}
            </div>
          )}

          {/* Dedicated Today's Sector Performance Section & Live Graph */}
          {!loading && !error && sectorsSummary.length > 0 && (
            <SectorPerformanceSection
              sectors={sectorsSummary}
              selectedSector={sectorFilter}
              onSelectSector={setSectorFilter}
              onSelectStock={handleOpenChart}
            />
          )}

          {/* Dedicated Top Section: LIVE INTRADAY MA CROSSOVERS (5m – 15m) */}
          {!loading && !error && (
            <section
              aria-label="Live Intraday MA Crossovers"
              className="rounded-lg border border-[#DCE4F0] bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE4F0] pb-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <ActivityIcon className="h-[18px] w-[18px] text-[#1D4ED8]" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[#0B1F44] sm:text-sm">
                    LIVE INTRADAY MA CROSSOVERS (5m – 15m)
                  </h2>
                  <span className="rounded border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-bold uppercase tabular-nums text-[#1D4ED8]">
                    Active TF: {activeTimeframe.toUpperCase()}
                  </span>
                </div>

                {/* Quick Intraday Radar Filter Tabs */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIntradayFilter("ALL")}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                      intradayFilter === "ALL"
                        ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                        : "border-[#DCE4F0] bg-[#F8FAFC] text-slate-700 hover:border-[#BFDBFE] hover:text-[#1D4ED8]"
                    }`}
                  >
                    <span>All Intraday Setups</span>
                    <span
                      className={`rounded px-1.5 text-[10px] font-bold tabular-nums ${
                        intradayFilter === "ALL"
                          ? "bg-white/20 text-white"
                          : "border border-[#DCE4F0] bg-white text-slate-600"
                      }`}
                    >
                      {stocks.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIntradayFilter("LIVE_BULLISH_CROSS")}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                      intradayFilter === "LIVE_BULLISH_CROSS"
                        ? "border-[#047857] bg-[#047857] text-white"
                        : "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]"
                    }`}
                  >
                    <span>Live Bullish Cross (5m/10m)</span>
                    <span
                      className={`rounded px-1.5 text-[10px] font-bold tabular-nums ${
                        intradayFilter === "LIVE_BULLISH_CROSS"
                          ? "bg-white/20 text-white"
                          : "bg-white text-[#047857]"
                      }`}
                    >
                      {radarSummary.liveBullishCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIntradayFilter("APPROACHING_BULLISH")}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                      intradayFilter === "APPROACHING_BULLISH"
                        ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                        : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE]"
                    }`}
                  >
                    <span>Approaching Cross (Converging)</span>
                    <span
                      className={`rounded px-1.5 text-[10px] font-bold tabular-nums ${
                        intradayFilter === "APPROACHING_BULLISH"
                          ? "bg-white/20 text-white"
                          : "bg-white text-[#1D4ED8]"
                      }`}
                    >
                      {radarSummary.approachingCount}
                    </span>
                  </button>
                </div>
              </div>

              {/* Priority Radar Cards for Live Bullish & Approaching Bullish Crossovers */}
              {radarSummary.featured.length === 0 ? (
                <div className="py-5 text-center text-xs font-medium text-slate-500">
                  No active Live Bullish or Approaching Bullish MA crossovers on{" "}
                  {activeTimeframe.toUpperCase()} right now. Switch timeframe (5m / 10m / 15m) or view all setups below.
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {radarSummary.featured.map((stock) => {
                    const isLiveCross = stock.ma_status === "LIVE_BULLISH_CROSS";
                    const tfLabel = (stock.timeframe || activeTimeframe).toUpperCase();
                    const spread = stock.ma_spread_pct ?? 0;
                    const isSelected = selectedSymbol === stock.symbol;

                    return (
                      <button
                        key={stock.symbol}
                        type="button"
                        onClick={() => handleOpenChart(stock.symbol)}
                        className={`flex flex-col justify-between rounded-lg border p-3.5 text-left transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                          isSelected
                            ? "border-[#1D4ED8] bg-[#EFF6FF]"
                            : "border-[#DCE4F0] bg-[#F8FAFC] hover:border-[#BFDBFE] hover:bg-[#F1F6FD]"
                        }`}
                      >
                        <div className="flex w-full items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-[#0B1F44]">
                                {stock.symbol}
                              </span>
                              <span className="text-xs font-semibold tabular-nums text-slate-700">
                                ₹{formatIndianPrice(stock.price)}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500 max-w-[180px]">
                              {stock.company_name || `${stock.symbol} Ltd`}
                            </p>
                          </div>

                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                              isLiveCross
                                ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                                : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
                            }`}
                          >
                            {isLiveCross && <TrendingUpIcon className="h-3 w-3" />}
                            {isLiveCross ? `LIVE ${tfLabel} CROSS` : `APPROACHING ${tfLabel} CROSS`}
                          </span>
                        </div>

                        <div className="mt-3 flex w-full items-center justify-between border-t border-[#DCE4F0] pt-2.5 text-[11px] tabular-nums">
                          <span className="text-slate-500">
                            MA Spread:{" "}
                            <strong
                              className={
                                spread >= 0 ? "text-[#047857]" : "text-[#1D4ED8]"
                              }
                            >
                              {spread >= 0 ? "+" : ""}
                              {spread.toFixed(2)}%
                            </strong>
                          </span>
                          <span className="text-slate-500">
                            Vol:{" "}
                            <strong className="text-[#0B1F44]">
                              {(stock.volume_expansion ?? stock.volume_ratio).toFixed(2)}x
                            </strong>
                          </span>
                          <span className="font-semibold text-[#1D4ED8]">
                            Score {stock.score}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* High-Density Institutional Screener Table */}
          {loading ? (
            <div className="flex h-64 items-center justify-center rounded-lg border border-[#DCE4F0] bg-white text-sm font-medium text-slate-500 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
              Scanning live {activeTimeframe} NSE intraday MA crossovers...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-6 text-center text-sm font-semibold text-[#B91C1C]">
              {error}
            </div>
          ) : (
            <ScreenerTable
              stocks={stocksWithPriority}
              sectorsSummary={sectorsSummary}
              activeTimeframe={activeTimeframe}
              selectedSymbol={selectedSymbol}
              onSelectStock={handleOpenChart}
              minScore={minScore}
              onMinScoreChange={setMinScore}
              crossFilter={crossFilter}
              onCrossFilterChange={setCrossFilter}
              sectorFilter={sectorFilter}
              onSectorFilterChange={setSectorFilter}
              priorityFilter={priorityFilter}
              onPriorityFilterChange={setPriorityFilter}
              onCyclePriority={handleCyclePriority}
              intradayFilter={intradayFilter}
              refreshIntervalSec={refreshIntervalSec}
              onRefreshIntervalChange={setRefreshIntervalSec}
            />
          )}
        </div>
      </main>

      {/* Institutional Footer Bar */}
      <footer className="relative z-10 border-t border-[#DCE4F0] bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span
              className={`h-2 w-2 rounded-full ${
                error ? "bg-[#B91C1C]" : "bg-[#047857]"
              }`}
            />
            <span>
              System Status:{" "}
              <strong className="font-semibold text-slate-700">
                {error ? "Degraded" : "Operational"}
              </strong>{" "}
              •{" "}
              {dataMode === "LIVE (PERSONAL USE ONLY)"
                ? "Upstox Live Feed"
                : dataMode === "NSE BACKUP (YFINANCE)"
                ? "NSE Backup Feed"
                : "Simulated Feed"}{" "}
              • TF: {activeTimeframe.toUpperCase()}
            </span>
          </div>
          <span className="text-xs font-semibold tracking-wider text-slate-500">
            Developed by RM
          </span>
        </div>
      </footer>
    </div>
  );
}
