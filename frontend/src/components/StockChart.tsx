import { useEffect, useMemo, useRef, useState } from "react";
import {
  ColorType,
  CrosshairMode,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineStyle,
  SeriesMarker,
  Time,
  createChart,
} from "lightweight-charts";
import { api } from "../services/api";
import { computeOrb } from "../utils/orb";
import { Stock } from "../types/scanner";
import { formatIndianPrice } from "../utils/exportTable";
import {
  ActivityIcon,
  AlertTriangleIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  EyeIcon,
  EyeOffIcon,
  SlidersIcon,
  TrendingUpIcon,
} from "./Icons";

interface CandleData {
  time: number | string;
  open: number;
  high: number;
  low: number;
  close: number;
}

interface ChartProps {
  data: CandleData[];
  symbol: string;
  stock?: Stock;
  timeframe: string;
  mode?: string;
  isMarketOpen?: boolean;
  onTimeframeChange: (tf: string) => void;
  onClose?: () => void;
}

interface LegendValues {
  open: number;
  high: number;
  low: number;
  close: number;
  fastMa: number | null;
  slowMa: number | null;
}

interface LiveHeaderState {
  price: number;
  pct_change: number;
  market_open?: boolean;
}

const INTRADAY_TIMEFRAMES = [
  { value: "5m", label: "5m" },
  { value: "10m", label: "10m" },
  { value: "15m", label: "15m" },
];

const HIGHER_TIMEFRAMES = [
  { value: "1h", label: "1H" },
  { value: "1d", label: "1D" },
];

function getTimeStepSeconds(timeframe: string): number {
  switch (timeframe) {
    case "5m":
      return 300;
    case "10m":
      return 600;
    case "15m":
      return 900;
    case "30m":
      return 1800;
    case "1h":
      return 3600;
    case "4h":
      return 14400;
    default:
      return 86400;
  }
}

function computeEmaValues(
  data: CandleData[],
  period: number
): (number | null)[] {
  const result: (number | null)[] = new Array(data.length).fill(null);
  if (data.length === 0) return result;
  const k = 2 / (period + 1);
  let ema = data[0].close;
  for (let i = 0; i < data.length; i++) {
    if (i > 0) {
      ema = data[i].close * k + ema * (1 - k);
    }
    if (i >= period - 1) {
      result[i] = ema;
    }
  }
  return result;
}

export default function StockChart({
  data,
  symbol,
  stock,
  timeframe,
  mode,
  isMarketOpen = false,
  onTimeframeChange,
  onClose,
}: ChartProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const indicatorsMenuRef = useRef<HTMLDivElement>(null);

  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const fastSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const slowSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const projFastSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const projSlowSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const supportLineRef = useRef<IPriceLine | null>(null);
  const resistanceLineRef = useRef<IPriceLine | null>(null);

  // ORB segmented line series refs (per-day)
  const orbSeriesRef = useRef<ISeriesApi<"Line">[]>([]);

  const markersRef = useRef<SeriesMarker<Time>[]>([]);

  const lastBarRef = useRef<{
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
  } | null>(null);
  const emaStateRef = useRef<{
    prevFast: number | null;
    prevSlow: number | null;
    currFast: number | null;
    currSlow: number | null;
  }>({ prevFast: null, prevSlow: null, currFast: null, currSlow: null });
  const crosshairActiveRef = useRef<boolean>(false);

  const [showMaCross, setShowMaCross] = useState<boolean>(true);
  const [showProjections, setShowProjections] = useState<boolean>(true);
  const [showSupportResistance, setShowSupportResistance] =
    useState<boolean>(true);
  const [indicatorsOpen, setIndicatorsOpen] = useState<boolean>(false);

  // ORB states (default 5m window = TradingView 0915–0920)
  const [showOrb, setShowOrb] = useState<boolean>(true);
  const [orbWindowMode, setOrbWindowMode] = useState<string>("5");
  const [orbDay, setOrbDay] = useState<string>("latest");
  const [orbData, setOrbData] = useState<CandleData[] | null>(null);

  const showMaCrossRef = useRef<boolean>(showMaCross);
  const showProjectionsRef = useRef<boolean>(showProjections);
  const fallbackPctRef = useRef<number>(stock?.pct_change ?? 0);
  showMaCrossRef.current = showMaCross;
  showProjectionsRef.current = showProjections;
  fallbackPctRef.current = stock?.pct_change ?? 0;

  const [aiSignal, setAiSignal] = useState<string>(
    "Analyzing intraday moving averages..."
  );
  const [crossType, setCrossType] = useState<"bullish" | "bearish" | "none">(
    "none"
  );
  const [legend, setLegend] = useState<LegendValues | null>(null);
  const [liveHeader, setLiveHeader] = useState<LiveHeaderState | null>(null);

  // Load ORB prefs
  useEffect(() => {
    try {
      const raw = localStorage.getItem("orb_prefs");
      if (raw) {
        const p = JSON.parse(raw);
        if (typeof p.showOrb === "boolean") setShowOrb(p.showOrb);
        if (typeof p.orbWindowMode === "string")
          setOrbWindowMode(p.orbWindowMode);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        "orb_prefs",
        JSON.stringify({ showOrb, orbWindowMode })
      );
    } catch {
      // ignore
    }
  }, [showOrb, orbWindowMode]);

  useEffect(() => {
    setOrbDay("latest");
  }, [symbol]);

  // If viewing higher timeframe, fetch 5m candles to compute exact 09:15–09:20 ORB
  const needOrb5m =
    showOrb && !!symbol && timeframe !== "1d" && timeframe !== "5m";

  useEffect(() => {
    if (!needOrb5m) {
      setOrbData(null);
      return;
    }
    const token = localStorage.getItem("token");
    if (!token) {
      setOrbData(null);
      return;
    }
    let active = true;
    setOrbData(null);
    api
      .getCandles(token, symbol, "5m")
      .then((res) => {
        if (active) setOrbData(res?.data || []);
      })
      .catch(() => {
        if (active) setOrbData(null);
      });
    return () => {
      active = false;
    };
  }, [needOrb5m, symbol]);

  useEffect(() => {
    setLiveHeader(
      stock
        ? {
            price: stock.price,
            pct_change: stock.pct_change,
            market_open: isMarketOpen,
          }
        : null
    );
  }, [symbol, stock?.price, stock?.pct_change, isMarketOpen]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        indicatorsMenuRef.current &&
        !indicatorsMenuRef.current.contains(e.target as Node)
      ) {
        setIndicatorsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const computedIndicators = useMemo(() => {
    const fastVals = computeEmaValues(data, 9);
    const slowVals = computeEmaValues(data, 21);

    const fastMA: { time: Time; value: number }[] = [];
    const slowMA: { time: Time; value: number }[] = [];
    const crossMarkers: SeriesMarker<Time>[] = [];

    for (let i = 0; i < data.length; i++) {
      const f = fastVals[i];
      const s = slowVals[i];
      if (f !== null) fastMA.push({ time: data[i].time as Time, value: f });
      if (s !== null) slowMA.push({ time: data[i].time as Time, value: s });

      if (
        i > 0 &&
        f !== null &&
        s !== null &&
        fastVals[i - 1] !== null &&
        slowVals[i - 1] !== null
      ) {
        const pf = fastVals[i - 1]!;
        const ps = slowVals[i - 1]!;
        if (pf <= ps && f > s) {
          crossMarkers.push({
            time: data[i].time as Time,
            position: "belowBar",
            color: "#059669",
            shape: "arrowUp",
            text: "Bull Cross",
          });
        } else if (pf >= ps && f < s) {
          crossMarkers.push({
            time: data[i].time as Time,
            position: "aboveBar",
            color: "#DC2626",
            shape: "arrowDown",
            text: "Bear Cross",
          });
        }
      }
    }

    let signalText = "No near-term intraday crossover detected.";
    let cType: "bullish" | "bearish" | "none" = "none";
    const projectedFast: { time: Time; value: number }[] = [];
    const projectedSlow: { time: Time; value: number }[] = [];

    if (fastMA.length > 5 && slowMA.length > 5) {
      const lastFast = fastMA[fastMA.length - 1];
      const lastSlow = slowMA[slowMA.length - 1];
      const prevFast = fastMA[fastMA.length - 2];
      const prevSlow = slowMA[slowMA.length - 2];

      const fastSlope = lastFast.value - prevFast.value;
      const slowSlope = lastSlow.value - prevSlow.value;
      const diff = lastFast.value - lastSlow.value;
      const slopeDiff = fastSlope - slowSlope;

      if (prevFast.value <= prevSlow.value && lastFast.value > lastSlow.value) {
        cType = "bullish";
        signalText = `Live ${timeframe} Bullish Crossover: 9-EMA crossed above 21-EMA on the current candle.`;
      } else if (
        prevFast.value >= prevSlow.value &&
        lastFast.value < lastSlow.value
      ) {
        cType = "bearish";
        signalText = `Live ${timeframe} Bearish Crossover: 9-EMA crossed below 21-EMA on the current candle.`;
      } else if (slopeDiff !== 0) {
        const candlesToCross = -diff / slopeDiff;
        const timeStep = getTimeStepSeconds(timeframe);

        if (
          candlesToCross > 0 &&
          candlesToCross < 25 &&
          typeof lastFast.time === "number"
        ) {
          const crossTime = new Date(
            (lastFast.time + candlesToCross * timeStep) * 1000
          );
          signalText = `Approaching ${timeframe} Cross: 9-EMA & 21-EMA converging to intersect in ~${Math.round(
            candlesToCross
          )} bars (approx. ${crossTime.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "UTC",
          })} IST).`;

          for (let i = 1; i <= Math.ceil(candlesToCross) + 2; i++) {
            const futureTime = (lastFast.time + i * timeStep) as Time;
            projectedFast.push({
              time: futureTime,
              value: lastFast.value + fastSlope * i,
            });
            projectedSlow.push({
              time: futureTime,
              value: lastSlow.value + slowSlope * i,
            });
          }
          cType = fastSlope > slowSlope ? "bullish" : "bearish";
        } else {
          cType = lastFast.value > lastSlow.value ? "bullish" : "bearish";
          signalText = `${timeframe} Trend Alignment: 9-EMA is ${
            lastFast.value > lastSlow.value ? "above" : "below"
          } 21-EMA (spread ${(
            ((lastFast.value - lastSlow.value) / lastSlow.value) *
            100
          ).toFixed(2)}%).`;
        }
      }
    }

    const latestCandle = data.length > 0 ? data[data.length - 1] : null;
    const latestLegend: LegendValues | null = latestCandle
      ? {
          open: latestCandle.open,
          high: latestCandle.high,
          low: latestCandle.low,
          close: latestCandle.close,
          fastMa: fastMA.length > 0 ? fastMA[fastMA.length - 1].value : null,
          slowMa: slowMA.length > 0 ? slowMA[slowMA.length - 1].value : null,
        }
      : null;

    return {
      fastMA,
      slowMA,
      crossMarkers,
      projectedFast,
      projectedSlow,
      signalText,
      cType,
      latestLegend,
    };
  }, [data, timeframe]);

  const orbEnabled = showOrb && timeframe !== "1d";
  const effectiveOrbMinutes = Number(orbWindowMode) || 5;

  const orbSource = useMemo(() => {
    if (timeframe === "5m") return data;
    return orbData || [];
  }, [timeframe, data, orbData]);

  const orb = useMemo(
    () =>
      computeOrb(orbSource, timeframe, {
        enabled: orbEnabled,
        minutes: effectiveOrbMinutes,
        day: orbDay,
      }),
    [orbSource, timeframe, orbEnabled, effectiveOrbMinutes, orbDay]
  );

  useEffect(() => {
    if (
      orbDay !== "latest" &&
      orb.availableDays.length > 0 &&
      !orb.availableDays.includes(orbDay)
    ) {
      setOrbDay("latest");
    }
  }, [orb.availableDays, orbDay]);

  const selectedOrbDay =
    orbDay !== "latest" && orb.availableDays.includes(orbDay)
      ? orbDay
      : "latest";

  // Effect 1: Build chart and series ONLY when candle data or timeframe changes
  useEffect(() => {
    if (!chartContainerRef.current) return;

    setAiSignal(computedIndicators.signalText);
    setCrossType(computedIndicators.cType);
    setLegend(computedIndicators.latestLegend);
    markersRef.current = computedIndicators.crossMarkers;

    const latestCandle = data.length > 0 ? data[data.length - 1] : null;
    lastBarRef.current =
      latestCandle && typeof latestCandle.time === "number"
        ? {
            time: latestCandle.time,
            open: latestCandle.open,
            high: latestCandle.high,
            low: latestCandle.low,
            close: latestCandle.close,
          }
        : null;

    const fLen = computedIndicators.fastMA.length;
    const sLen = computedIndicators.slowMA.length;
    emaStateRef.current = {
      prevFast: fLen >= 2 ? computedIndicators.fastMA[fLen - 2].value : null,
      prevSlow: sLen >= 2 ? computedIndicators.slowMA[sLen - 2].value : null,
      currFast: fLen >= 1 ? computedIndicators.fastMA[fLen - 1].value : null,
      currSlow: sLen >= 1 ? computedIndicators.slowMA[sLen - 1].value : null,
    };

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "#FFFFFF" },
        textColor: "#334155",
      },
      grid: {
        vertLines: { color: "#E2E8F0" },
        horzLines: { color: "#E2E8F0" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "#94A3B8", labelBackgroundColor: "#0B1F44" },
        horzLine: { color: "#94A3B8", labelBackgroundColor: "#0B1F44" },
      },
      timeScale: {
        borderColor: "#DCE4F0",
        timeVisible: true,
        secondsVisible: false,
      },
      rightPriceScale: {
        borderColor: "#DCE4F0",
      },
      width: chartContainerRef.current.clientWidth,
      height: 390,
    });
    chartRef.current = chart;

    const candleSeries = chart.addCandlestickSeries({
      upColor: "#059669",
      downColor: "#DC2626",
      borderVisible: false,
      wickUpColor: "#059669",
      wickDownColor: "#DC2626",
    });
    candleSeries.setData(
      data.map((d) => ({
        ...d,
        time: d.time as Time,
      }))
    );
    candleSeriesRef.current = candleSeries;

    const maVisible = showMaCrossRef.current;
    const projVisible = maVisible && showProjectionsRef.current;

    if (maVisible && computedIndicators.crossMarkers.length > 0) {
      candleSeries.setMarkers(computedIndicators.crossMarkers);
    }

    const fastSeries = chart.addLineSeries({
      color: "#1D4ED8",
      lineWidth: 2,
      title: "9-EMA",
      visible: maVisible,
    });
    fastSeries.setData(computedIndicators.fastMA);
    fastSeriesRef.current = fastSeries;

    const slowSeries = chart.addLineSeries({
      color: "#D97706",
      lineWidth: 2,
      title: "21-EMA",
      visible: maVisible,
    });
    slowSeries.setData(computedIndicators.slowMA);
    slowSeriesRef.current = slowSeries;

    if (computedIndicators.projectedFast.length > 0) {
      const projFastSeries = chart.addLineSeries({
        color: "#1D4ED8",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        visible: projVisible,
      });
      projFastSeries.setData(computedIndicators.projectedFast);
      projFastSeriesRef.current = projFastSeries;

      const projSlowSeries = chart.addLineSeries({
        color: "#D97706",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        visible: projVisible,
      });
      projSlowSeries.setData(computedIndicators.projectedSlow);
      projSlowSeriesRef.current = projSlowSeries;
    } else {
      projFastSeriesRef.current = null;
      projSlowSeriesRef.current = null;
    }

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        crosshairActiveRef.current = false;
        const bar = lastBarRef.current;
        if (bar) {
          setLegend({
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
            fastMa: emaStateRef.current.currFast,
            slowMa: emaStateRef.current.currSlow,
          });
        } else {
          setLegend(computedIndicators.latestLegend);
        }
        return;
      }
      const candlePoint = param.seriesData.get(candleSeries) as
        | { open: number; high: number; low: number; close: number }
        | undefined;
      if (!candlePoint) {
        crosshairActiveRef.current = false;
        return;
      }
      crosshairActiveRef.current = true;
      const fastPoint = param.seriesData.get(fastSeries) as
        | { value: number }
        | undefined;
      const slowPoint = param.seriesData.get(slowSeries) as
        | { value: number }
        | undefined;
      setLegend({
        open: candlePoint.open,
        high: candlePoint.high,
        low: candlePoint.low,
        close: candlePoint.close,
        fastMa: fastPoint ? fastPoint.value : null,
        slowMa: slowPoint ? slowPoint.value : null,
      });
    });

    chart.timeScale().fitContent();

    const handleResize = () => {
      if (chartContainerRef.current) {
        chart.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    };
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      supportLineRef.current = null;
      resistanceLineRef.current = null;
      orbSeriesRef.current = [];
      candleSeriesRef.current = null;
      fastSeriesRef.current = null;
      slowSeriesRef.current = null;
      projFastSeriesRef.current = null;
      projSlowSeriesRef.current = null;
      chartRef.current = null;
      chart.remove();
    };
  }, [data, timeframe, computedIndicators]);

  // Effect 2: Toggle MA Cross, Projections & Markers
  useEffect(() => {
    fastSeriesRef.current?.applyOptions({ visible: showMaCross });
    slowSeriesRef.current?.applyOptions({ visible: showMaCross });
    projFastSeriesRef.current?.applyOptions({
      visible: showMaCross && showProjections,
    });
    projSlowSeriesRef.current?.applyOptions({
      visible: showMaCross && showProjections,
    });
    candleSeriesRef.current?.setMarkers(showMaCross ? markersRef.current : []);
  }, [showMaCross, showProjections]);

  // Effect 3: Support/Resistance lines
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    if (!candleSeries) return;

    if (supportLineRef.current) {
      candleSeries.removePriceLine(supportLineRef.current);
      supportLineRef.current = null;
    }
    if (resistanceLineRef.current) {
      candleSeries.removePriceLine(resistanceLineRef.current);
      resistanceLineRef.current = null;
    }

    if (showSupportResistance && stock) {
      if (typeof stock.support === "number" && stock.support > 0) {
        supportLineRef.current = candleSeries.createPriceLine({
          price: stock.support,
          color: "#047857",
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: "Support",
        });
      }
      if (typeof stock.resistance === "number" && stock.resistance > 0) {
        resistanceLineRef.current = candleSeries.createPriceLine({
          price: stock.resistance,
          color: "#1D4ED8",
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: "Resistance",
        });
      }
    }
  }, [
    showSupportResistance,
    stock?.support,
    stock?.resistance,
    data,
    timeframe,
  ]);

  // Effect 3b: Draw PER-DAY ORB segments (High green, Low red, Mid orange)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    // Remove previous per-day ORB series
    for (const s of orbSeriesRef.current) {
      try {
        chart.removeSeries(s);
      } catch {
        // ignore
      }
    }
    orbSeriesRef.current = [];

    if (!orbEnabled || timeframe === "1d" || !orb.hasData || orb.perDay.length === 0) {
      return;
    }

    const makeSeg = (
      color: string,
      title: string,
      getValue: (d: typeof orb.perDay[number]) => number
    ) => {
      const s = chart.addLineSeries({
        color,
        lineWidth: 2,
        title,
        crosshairMarkerVisible: false,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      const points: { time: Time; value: number }[] = [];
      for (const d of orb.perDay) {
        points.push({ time: d.startTime as Time, value: getValue(d) });
        points.push({ time: d.lastSessionCandleTime as Time, value: getValue(d) });
      }
      points.sort((a, b) => (a.time as number) - (b.time as number));
      // Filter duplicates / out-of-order
      const clean: { time: Time; value: number }[] = [];
      for (const p of points) {
        if (clean.length === 0 || (p.time as number) > (clean[clean.length - 1].time as number)) {
          clean.push(p);
        }
      }
      s.setData(clean);
      orbSeriesRef.current.push(s);
    };

    makeSeg("#059669", "ORB H", (d) => d.orbHigh);
    makeSeg("#DC2626", "ORB L", (d) => d.orbLow);
    makeSeg("#D97706", "ORB Mid", (d) => d.orbMid);
  }, [orbEnabled, orb, timeframe, data]);

  // Effect 4: 1.5-second Real-Time Live Tick Stream
  useEffect(() => {
    let active = true;
    const token = localStorage.getItem("token");
    if (!token || !symbol) return;

    const stepSec = getTimeStepSeconds(timeframe);
    const k9 = 2 / (9 + 1);
    const k21 = 2 / (21 + 1);

    const pollTick = async () => {
      try {
        const tick = await api.getLiveTick(token, symbol);
        if (!active || typeof tick?.price !== "number" || tick.price <= 0)
          return;

        setLiveHeader({
          price: tick.price,
          pct_change:
            typeof tick.pct_change === "number"
              ? tick.pct_change
              : fallbackPctRef.current,
          market_open: Boolean(tick.market_open),
        });

        const candleSeries = candleSeriesRef.current;
        const currentBar = lastBarRef.current;
        if (!candleSeries || !currentBar) return;

        const tickIst =
          typeof tick.timestamp === "number" ? tick.timestamp : currentBar.time;
        const tickBucketTime = Math.floor(tickIst / stepSec) * stepSec;

        let updatedBar = currentBar;
        const emaState = emaStateRef.current;

        const sameIstDay =
          Math.floor(tickBucketTime / 86400) ===
          Math.floor(currentBar.time / 86400);
        if (
          tick.market_open &&
          tickBucketTime > currentBar.time &&
          (sameIstDay || timeframe === "1d")
        ) {
          emaState.prevFast = emaState.currFast;
          emaState.prevSlow = emaState.currSlow;
          updatedBar = {
            time: tickBucketTime,
            open: tick.price,
            high: tick.price,
            low: tick.price,
            close: tick.price,
          };
        } else {
          updatedBar = {
            time: currentBar.time,
            open: currentBar.open,
            high: Math.max(currentBar.high, tick.price),
            low: Math.min(currentBar.low, tick.price),
            close: tick.price,
          };
        }

        lastBarRef.current = updatedBar;
        candleSeries.update({
          ...updatedBar,
          time: updatedBar.time as Time,
        });

        if (emaState.prevFast !== null) {
          const nextFast = updatedBar.close * k9 + emaState.prevFast * (1 - k9);
          emaState.currFast = nextFast;
          fastSeriesRef.current?.update({
            time: updatedBar.time as Time,
            value: nextFast,
          });
        }
        if (emaState.prevSlow !== null) {
          const nextSlow =
            updatedBar.close * k21 + emaState.prevSlow * (1 - k21);
          emaState.currSlow = nextSlow;
          slowSeriesRef.current?.update({
            time: updatedBar.time as Time,
            value: nextSlow,
          });
        }

        if (!crosshairActiveRef.current) {
          setLegend({
            open: updatedBar.open,
            high: updatedBar.high,
            low: updatedBar.low,
            close: updatedBar.close,
            fastMa: emaState.currFast,
            slowMa: emaState.currSlow,
          });
        }
      } catch {
        // ignore
      }
    };

    const intervalId = setInterval(pollTick, 1500);
    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [symbol, timeframe]);

  const displayPrice = liveHeader?.price ?? stock?.price ?? 0;
  const displayPctChange = liveHeader?.pct_change ?? stock?.pct_change ?? 0;
  const sessionOpen = liveHeader?.market_open ?? isMarketOpen;
  const isPositive = displayPctChange >= 0;
  const activeOverlayCount =
    (showMaCross ? 1 : 0) +
    (showMaCross && showProjections ? 1 : 0) +
    (showSupportResistance && stock ? 1 : 0) +
    (orbEnabled && orb.hasData ? 1 : 0);

  // Breakout markers for current ORB day (triangles on breakout candle)
  const orbBreakoutMarkers = useMemo<SeriesMarker<Time>[]>(() => {
    if (!orbEnabled || timeframe === "1d" || !orb.hasData || !orb.perDay.length) {
      return [];
    }
    const markers: SeriesMarker<Time>[] = [];
    for (const d of orb.perDay) {
      const session = (data || []).filter(
        (c): c is CandleData & { time: number } => typeof c.time === "number"
      );
      const inRange = session.filter(
        (c) => c.time >= d.startTime && c.time <= d.lastSessionCandleTime
      );
      for (const c of inRange) {
        if (c.time <= d.endTime) continue;
        if (c.high > d.orbHigh) {
          markers.push({
            time: c.time as Time,
            position: "belowBar",
            color: "#059669",
            shape: "arrowUp",
            text: "",
          });
          break;
        }
        if (c.low < d.orbLow) {
          markers.push({
            time: c.time as Time,
            position: "aboveBar",
            color: "#DC2626",
            shape: "arrowDown",
            text: "",
          });
          break;
        }
      }
    }
    return markers;
  }, [orbEnabled, orb, timeframe, data]);

  // Apply ORB breakout markers separately (combined with MA cross markers when enabled)
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    if (!candleSeries) return;
    const combined = [...(showMaCross ? markersRef.current : []), ...orbBreakoutMarkers];
    combined.sort((a, b) => (a.time as number) - (b.time as number));
    candleSeries.setMarkers(combined);
  }, [showMaCross, orbBreakoutMarkers, data, timeframe]);

  return (
    <div className="relative w-full rounded-lg border border-[#DCE4F0] bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
      {/* Chart Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE4F0] px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold tracking-tight text-[#0B1F44] sm:text-lg">
                {symbol}
              </h3>
              <span className="rounded border border-[#BFDBFE] bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                {timeframe.toUpperCase()} • IST
              </span>
              {stock?.exchange && (
                <span className="rounded border border-[#DCE4F0] bg-[#F4F7FB] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                  {stock.exchange}
                </span>
              )}
            </div>
            {stock?.company_name && (
              <p className="text-xs font-medium text-slate-500">
                {stock.company_name}
              </p>
            )}
          </div>

          {stock && (
            <div className="flex flex-wrap items-center gap-2 border-l border-[#DCE4F0] pl-3">
              <span className="rounded-md border border-[#DCE4F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-bold tabular-nums text-[#0B1F44]">
                ₹{formatIndianPrice(displayPrice)}
              </span>
              <span
                className={`rounded-md border px-2 py-1 text-xs font-semibold tabular-nums ${
                  isPositive
                    ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                    : "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                }`}
              >
                {isPositive ? "+" : ""}
                {displayPctChange}%
              </span>
              {typeof stock.ma_spread_pct === "number" && (
                <span
                  className={`rounded-md border px-2 py-1 text-xs font-semibold tabular-nums ${
                    stock.ma_spread_pct >= 0
                      ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                      : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
                  }`}
                >
                  Spread: {stock.ma_spread_pct >= 0 ? "+" : ""}
                  {stock.ma_spread_pct.toFixed(2)}%
                </span>
              )}
              <span className="rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-1 text-xs font-semibold tabular-nums text-[#1D4ED8]">
                Score: {stock.score}
              </span>

              {orbEnabled &&
                orb.hasData &&
                orb.orbHigh !== null &&
                orb.orbLow !== null &&
                orb.orbMid !== null && (
                  <>
                    <span
                      className="rounded-md border border-[#DCE4F0] bg-[#F8FAFC] px-2 py-1 text-xs font-semibold tabular-nums text-slate-700"
                      title={`ORB window ${orb.windowLabel} IST • Session ${orb.sessionDate || ""}`}
                    >
                      ORB {orb.windowLabel}
                    </span>
                    <span
                      className="rounded-md border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-1 text-xs font-semibold tabular-nums text-[#047857]"
                      title={`ORB High • ${orb.windowLabel} IST`}
                    >
                      ORB H: ₹{formatIndianPrice(orb.orbHigh)}
                    </span>
                    <span
                      className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-xs font-semibold tabular-nums text-[#B91C1C]"
                      title={`ORB Low • ${orb.windowLabel} IST`}
                    >
                      ORB L: ₹{formatIndianPrice(orb.orbLow)}
                    </span>
                    <span
                      className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-1 text-xs font-semibold tabular-nums text-[#B45309]"
                      title={`ORB Mid = (High + Low) / 2`}
                    >
                      ORB Mid: ₹{formatIndianPrice(orb.orbMid)}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-1 text-xs font-semibold tabular-nums ${
                        orb.status === "BREAKOUT_UP"
                          ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                          : orb.status === "BREAKDOWN"
                          ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                          : orb.status === "FAILED_BREAKOUT"
                          ? "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
                          : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
                      }`}
                      title={`ORB Context: ${orb.context || "—"} • Status: ${
                        orb.status || "—"
                      } • Score: ${orb.orbScore?.toFixed(0) ?? "—"}`}
                    >
                      ORB {orb.context} •{" "}
                      {orb.status?.replace("_", " ") || "PENDING"}
                    </span>
                  </>
                )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Chart timeframe"
            className="inline-flex flex-wrap items-center gap-1 rounded-md border border-[#DCE4F0] bg-[#F4F7FB] p-0.5"
          >
            {INTRADAY_TIMEFRAMES.map((tf) => {
              const active = timeframe === tf.value;
              return (
                <button
                  key={tf.value}
                  type="button"
                  onClick={() => onTimeframeChange(tf.value)}
                  className={`rounded px-2.5 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                    active
                      ? "bg-[#1D4ED8] text-white shadow-sm"
                      : "text-slate-700 hover:bg-white hover:text-[#1D4ED8]"
                  }`}
                >
                  {tf.label}
                </button>
              );
            })}

            <span className="mx-1 border-l border-[#DCE4F0] pl-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Higher TF
            </span>

            {HIGHER_TIMEFRAMES.map((tf) => {
              const active = timeframe === tf.value;
              return (
                <button
                  key={tf.value}
                  type="button"
                  onClick={() => onTimeframeChange(tf.value)}
                  className={`rounded px-2 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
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

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chart"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE4F0] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-[#F1F6FD] hover:text-[#0B1F44] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <CloseIcon className="h-4 w-4" />
              <span>Close</span>
            </button>
          )}
        </div>
      </div>

      {/* Dedicated Chart Indicator Toolbar + Live Session Status */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE4F0] bg-[#F8FAFC] px-4 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-2" ref={indicatorsMenuRef}>
          {sessionOpen ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#047857]">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#10B981] opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#10B981]" />
              </span>
              NSE LIVE STREAMING
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE4F0] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
              LAST SESSION CLOSE (IST)
            </span>
          )}

          {/* Indicators Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIndicatorsOpen((prev) => !prev)}
              aria-expanded={indicatorsOpen}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                indicatorsOpen
                  ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                  : "border-[#DCE4F0] bg-white text-slate-700 hover:border-[#BFDBFE] hover:text-[#1D4ED8]"
              }`}
            >
              <SlidersIcon className="h-4 w-4 text-[#64748B]" />
              <span>Indicators</span>
              <span className="rounded bg-[#EEF3FA] px-1.5 py-0.2 text-[10px] font-bold tabular-nums text-[#1E3A8A]">
                {activeOverlayCount}
              </span>
              <ChevronDownIcon className="h-3.5 w-3.5 text-[#64748B]" />
            </button>

            {indicatorsOpen && (
              <div className="absolute left-0 top-full z-30 mt-2 w-72 rounded-lg border border-[#DCE4F0] bg-white p-3 shadow-lg">
                <p className="mb-2 border-b border-[#DCE4F0] pb-2 text-[11px] font-semibold uppercase tracking-wider text-[#1E3A8A]">
                  Chart Overlays
                </p>
                <div className="space-y-2 text-xs">
                  <label className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 hover:bg-[#F1F6FD]">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={showMaCross}
                        onChange={(e) => setShowMaCross(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-[#DCE4F0] accent-[#1D4ED8]"
                      />
                      <span className="font-medium text-slate-800">
                        MA Cross (9 / 21)
                      </span>
                    </div>
                    <span className="text-[10px] font-semibold text-[#1D4ED8]">
                      EMA
                    </span>
                  </label>

                  <label
                    className={`flex items-center justify-between rounded-md px-2 py-1.5 ${
                      showMaCross
                        ? "cursor-pointer hover:bg-[#F1F6FD]"
                        : "cursor-not-allowed opacity-50"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={showProjections}
                        disabled={!showMaCross}
                        onChange={(e) => setShowProjections(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-[#DCE4F0] accent-[#1D4ED8]"
                      />
                      <span className="font-medium text-slate-800">
                        MA Crossover Projection
                      </span>
                    </div>
                    <span className="text-[10px] font-medium text-slate-500">
                      Dashed
                    </span>
                  </label>

                  <label
                    className={`flex items-center justify-between rounded-md px-2 py-1.5 ${
                      timeframe === "1d"
                        ? "cursor-not-allowed opacity-50"
                        : "cursor-pointer hover:bg-[#F1F6FD]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={showOrb}
                        disabled={timeframe === "1d"}
                        onChange={(e) => setShowOrb(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-[#DCE4F0] accent-[#1D4ED8]"
                      />
                      <span className="font-medium text-slate-800">
                        ORB Range ({orb.windowLabel || "09:15–09:20"})
                      </span>
                    </div>
                    <span className="text-[10px] font-medium text-[#047857]">
                      High / Low / Mid
                    </span>
                  </label>

                  {showOrb && timeframe !== "1d" && (
                    <div className="space-y-1.5 rounded-md border border-[#DCE4F0] bg-[#F8FAFC] p-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          ORB Duration
                        </span>
                        <select
                          value={orbWindowMode}
                          onChange={(e) => setOrbWindowMode(e.target.value)}
                          className="rounded border border-[#DCE4F0] bg-white px-1.5 py-1 text-[11px] font-medium text-slate-700"
                        >
                          <option value="5">5 Min (09:15–09:20)</option>
                          <option value="10">10 Min (09:15–09:25)</option>
                          <option value="15">15 Min (09:15–09:30)</option>
                          <option value="30">30 Min (09:15–09:45)</option>
                          <option value="60">60 Min (09:15–10:15)</option>
                        </select>
                      </div>

                      {orb.availableDays.length > 1 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Session Day
                          </span>
                          <select
                            value={selectedOrbDay}
                            onChange={(e) => setOrbDay(e.target.value)}
                            className="rounded border border-[#DCE4F0] bg-white px-1.5 py-1 text-[11px] font-medium text-slate-700"
                          >
                            <option value="latest">Latest</option>
                            {orb.availableDays.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  {stock && (
                    <label className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 hover:bg-[#F1F6FD]">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={showSupportResistance}
                          onChange={(e) =>
                            setShowSupportResistance(e.target.checked)
                          }
                          className="h-3.5 w-3.5 rounded border-[#DCE4F0] accent-[#1D4ED8]"
                        />
                        <span className="font-medium text-slate-800">
                          Support / Resistance
                        </span>
                      </div>
                      <span className="text-[10px] font-medium text-[#047857]">
                        Levels
                      </span>
                    </label>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Quick Toggle: MA Cross */}
          <button
            type="button"
            onClick={() => setShowMaCross((prev) => !prev)}
            aria-pressed={showMaCross}
            className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
              showMaCross
                ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE]"
                : "border-[#DCE4F0] bg-white text-[#64748B] hover:bg-[#F1F6FD] hover:text-slate-800"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                showMaCross ? "bg-[#1D4ED8]" : "bg-[#64748B]"
              }`}
            />
            <span>MA Cross (EMA/SMA)</span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${
                showMaCross
                  ? "bg-[#1D4ED8] text-white"
                  : "bg-slate-200 text-slate-600"
              }`}
            >
              {showMaCross ? "ON" : "OFF"}
            </span>
            {showMaCross ? (
              <EyeIcon className="h-4 w-4 text-[#1D4ED8]" />
            ) : (
              <EyeOffIcon className="h-4 w-4 text-[#64748B]" />
            )}
          </button>

          {/* Quick Toggle: ORB */}
          <button
            type="button"
            onClick={() => setShowOrb((prev) => !prev)}
            disabled={timeframe === "1d"}
            title={
              timeframe === "1d"
                ? "ORB is available on intraday timeframes only (5m/10m/15m/30m/1H)"
                : "Toggle Opening Range Breakout High/Low/Mid lines"
            }
            aria-pressed={showOrb}
            className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
              timeframe === "1d"
                ? "cursor-not-allowed border-[#DCE4F0] bg-slate-100 text-slate-400"
                : showOrb
                ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]"
                : "border-[#DCE4F0] bg-white text-[#64748B] hover:bg-[#F1F6FD] hover:text-slate-800"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                showOrb && timeframe !== "1d"
                  ? "bg-[#059669]"
                  : "bg-[#64748B]"
              }`}
            />
            <span>ORB Range</span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${
                showOrb && timeframe !== "1d"
                  ? "bg-[#047857] text-white"
                  : "bg-slate-200 text-slate-600"
              }`}
            >
              {showOrb && timeframe !== "1d" ? "ON" : "OFF"}
            </span>
            {showOrb && timeframe !== "1d" ? (
              <EyeIcon className="h-4 w-4 text-[#047857]" />
            ) : (
              <EyeOffIcon className="h-4 w-4 text-[#64748B]" />
            )}
          </button>

          {/* ORB Window & Day quick selectors */}
          {showOrb && timeframe !== "1d" && (
            <>
              <select
                value={orbWindowMode}
                onChange={(e) => setOrbWindowMode(e.target.value)}
                title="ORB Window: duration in minutes from 09:15 IST"
                className="rounded-md border border-[#DCE4F0] bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#BFDBFE] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="5">ORB: 5m (0915–0920)</option>
                <option value="10">ORB: 10m</option>
                <option value="15">ORB: 15m</option>
                <option value="30">ORB: 30m</option>
                <option value="60">ORB: 60m</option>
              </select>

              {orb.availableDays.length > 1 && (
                <select
                  value={selectedOrbDay}
                  onChange={(e) => setOrbDay(e.target.value)}
                  title="ORB Session Day (IST)"
                  className="rounded-md border border-[#DCE4F0] bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#BFDBFE] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  <option value="latest">ORB Day: Latest</option>
                  {orb.availableDays.map((d) => (
                    <option key={d} value={d}>
                      ORB Day: {d}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>

        {/* Color Legend Pills */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {showMaCross && (
            <>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <span className="h-0.5 w-3.5 rounded-full bg-[#1D4ED8]" />
                9-EMA (Fast)
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <span className="h-0.5 w-3.5 rounded-full bg-[#D97706]" />
                21-EMA (Slow)
              </span>
            </>
          )}
          {orbEnabled && orb.hasData && (
            <>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                <span className="h-0.5 w-3.5 rounded-full bg-[#059669]" />
                ORB H
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                <span className="h-0.5 w-3.5 rounded-full bg-[#DC2626]" />
                ORB L
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                <span className="h-0.5 w-3.5 rounded-full bg-[#D97706]" />
                ORB Mid
              </span>
            </>
          )}
          {showSupportResistance && stock && (
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
              <TrendingUpIcon className="h-4 w-4 text-[#047857]" />
              S: ₹{formatIndianPrice(stock.support)} / R: ₹
              {formatIndianPrice(stock.resistance)}
            </span>
          )}
        </div>
      </div>

      {/* Warning if Chart is Simulated */}
      {mode === "SIMULATED" && (
        <div className="border-b border-[#DCE4F0] bg-amber-50/70 px-4 py-2 sm:px-5">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-amber-800">
            <AlertTriangleIcon className="h-4 w-4 text-amber-600" />
            <span>
              Upstox history unavailable for this instrument. Rendering
              simulated {timeframe} OHLC series.
            </span>
          </div>
        </div>
      )}

      {/* Chart Canvas + Top-Left Live Legend Readout */}
      <div className="relative p-3 sm:p-4">
        {legend && (
          <div className="pointer-events-none absolute left-5 top-5 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-[#DCE4F0] bg-white/95 px-2.5 py-1 text-[11px] font-medium tabular-nums text-slate-700 shadow-sm backdrop-blur-sm">
            <span>
              O <strong className="text-[#0B1F44]">{legend.open.toFixed(2)}</strong>
            </span>
            <span>
              H <strong className="text-[#047857]">{legend.high.toFixed(2)}</strong>
            </span>
            <span>
              L <strong className="text-[#B91C1C]">{legend.low.toFixed(2)}</strong>
            </span>
            <span>
              C <strong className="text-[#0B1F44]">{legend.close.toFixed(2)}</strong>
            </span>
            {showMaCross && (
              <span className="border-l border-[#DCE4F0] pl-2.5">
                <span className="text-[#1D4ED8]">
                  MA Fast:{" "}
                  <strong>
                    {legend.fastMa !== null ? legend.fastMa.toFixed(2) : "—"}
                  </strong>
                </span>
                <span className="mx-1.5 text-slate-300">|</span>
                <span className="text-[#D97706]">
                  MA Slow:{" "}
                  <strong>
                    {legend.slowMa !== null ? legend.slowMa.toFixed(2) : "—"}
                  </strong>
                </span>
              </span>
            )}
          </div>
        )}

        {/* ORB Info Box like TradingView */}
        {orbEnabled && orb.hasData && orb.current && (
          <div className="pointer-events-none absolute right-5 top-5 z-10 flex flex-col gap-1 rounded-md border border-[#DCE4F0] bg-white/95 px-3 py-2 text-[11px] font-medium tabular-nums text-slate-700 shadow-sm backdrop-blur-sm">
            <div className="font-semibold text-[#0B1F44]">
              ORB Range Breakout {orb.windowLabel} • {orb.sessionDate}
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[#047857]">
                H: <strong>{orb.current.orbHigh.toFixed(2)}</strong>
              </span>
              <span className="text-[#D97706]">
                Mid: <strong>{orb.current.orbMid.toFixed(2)}</strong>
              </span>
              <span className="text-[#B91C1C]">
                L: <strong>{orb.current.orbLow.toFixed(2)}</strong>
              </span>
            </div>
            <div className="text-[10px] text-slate-500">
              Range: {orb.current.orbRangePct.toFixed(2)}% • {orb.current.context} •{" "}
              {orb.current.status.replace("_", " ")}
            </div>
          </div>
        )}

        <div ref={chartContainerRef} className="w-full" />
      </div>

      {/* Predictive Analysis Readout */}
      {showMaCross && (
        <div className="border-t border-[#DCE4F0] px-4 py-3 sm:px-5">
          <div
            className={`flex items-start gap-3 rounded-lg border px-3.5 py-2.5 text-xs ${
              crossType === "bullish"
                ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                : crossType === "bearish"
                ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
            }`}
          >
            <ActivityIcon className="mt-0.5 h-[18px] w-[18px] shrink-0" />
            <div>
              <strong className="mb-0.5 flex items-center gap-1.5 font-semibold text-[#0B1F44]">
                <span>
                  Intraday Moving Average Crossover Analysis ({timeframe})
                </span>
                {crossType !== "none" && (
                  <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                    <CheckIcon className="h-3 w-3" />
                    {crossType}
                  </span>
                )}
              </strong>
              <p className="leading-relaxed">{aiSignal}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}