export interface CandleLike {
  time: number | string;
  open: number;
  high: number;
  low: number;
  close: number;
}

export type OrbContext = "TIGHT" | "NORMAL" | "WIDE";

export type OrbStatus =
  | "BREAKOUT_UP"
  | "BREAKDOWN"
  | "INSIDE_RANGE"
  | "FAILED_BREAKOUT"
  | "PENDING";

export interface OrbOptions {
  enabled: boolean;
  minutes: number; // 5, 10, 15, 30, 60
  day?: "latest" | string; // "YYYY-MM-DD" or "latest"
}

export interface OrbDayRange {
  dateKey: string;
  orbHigh: number;
  orbLow: number;
  orbMid: number;
  orbRangePct: number;
  context: OrbContext;
  status: OrbStatus;
  orbScore: number;
  distToHighPct: number;
  distToLowPct: number;
  breakoutUp: boolean;
  breakoutDown: boolean;
  startTime: number;
  endTime: number;
  firstRangeCandleTime: number;
  lastSessionCandleTime: number;
  windowStartMin: number;
  windowEndMin: number;
}

export interface OrbResult {
  enabled: boolean;
  windowLabel: string;
  minutes: number;
  current: OrbDayRange | null;
  perDay: OrbDayRange[];
  availableDays: string[];
  sessionDate: string | null;
  orbHigh: number | null;
  orbLow: number | null;
  orbMid: number | null;
  orbRangePct: number | null;
  context: OrbContext | null;
  status: OrbStatus | null;
  orbScore: number | null;
  distToHighPct: number | null;
  distToLowPct: number | null;
  hasData: boolean;
  message?: string;
}

function istPartsFromShifted(shiftedSec: number) {
  const d = new Date(shiftedSec * 1000);
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth(),
    day: d.getUTCDate(),
    h: d.getUTCHours(),
    m: d.getUTCMinutes(),
  };
}

function dateKeyFromParts(p: { y: number; mo: number; day: number }): string {
  const mm = String(p.mo + 1).padStart(2, "0");
  const dd = String(p.day).padStart(2, "0");
  return `${p.y}-${mm}-${dd}`;
}

function formatMinutes(total: number): string {
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function emptyResult(
  minutes: number,
  windowLabel: string,
  message?: string
): OrbResult {
  return {
    enabled: true,
    windowLabel,
    minutes,
    current: null,
    perDay: [],
    availableDays: [],
    sessionDate: null,
    orbHigh: null,
    orbLow: null,
    orbMid: null,
    orbRangePct: null,
    context: null,
    status: null,
    orbScore: null,
    distToHighPct: null,
    distToLowPct: null,
    hasData: false,
    message,
  };
}

export function computeOrb(
  data: CandleLike[],
  timeframe: string,
  options: OrbOptions
): OrbResult {
  const enabled = options.enabled && timeframe !== "1d";
  const minutes = Math.max(1, Math.round(options.minutes || 5));
  const startMinute = 9 * 60 + 15; // 09:15 IST
  const endMinute = startMinute + minutes;
  const windowLabel = `${formatMinutes(startMinute)}–${formatMinutes(endMinute)}`;

  if (!enabled) {
    return {
      ...emptyResult(minutes, windowLabel),
      enabled: false,
    };
  }

  const numeric = (data || []).filter(
    (c): c is CandleLike & { time: number } => typeof c.time === "number"
  );

  if (numeric.length === 0) {
    return emptyResult(minutes, windowLabel, "No intraday candles available for ORB.");
  }

  // Group candles by IST trading date
  const byDate = new Map<string, (CandleLike & { time: number })[]>();
  for (const c of numeric) {
    const key = dateKeyFromParts(istPartsFromShifted(c.time));
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key)!.push(c);
  }

  const availableDays = Array.from(byDate.keys()).sort().reverse();
  const requestedDay =
    options.day && options.day !== "latest" ? options.day : null;
  const sessionDate =
    requestedDay && availableDays.includes(requestedDay)
      ? requestedDay
      : availableDays[0] ?? null;

  const perDay: OrbDayRange[] = [];

  for (const dateKey of availableDays) {
    const sessionCandles = (byDate.get(dateKey) || []).slice().sort((a, b) => a.time - b.time);
    if (sessionCandles.length === 0) continue;

    const orbCandles = sessionCandles.filter((c) => {
      const p = istPartsFromShifted(c.time);
      const mins = p.h * 60 + p.m;
      return mins >= startMinute && mins < endMinute;
    });

    if (orbCandles.length === 0) continue;

    const orbHigh = Math.max(...orbCandles.map((c) => c.high));
    const orbLow = Math.min(...orbCandles.map((c) => c.low));
    const orbMid = (orbHigh + orbLow) / 2;
    const orbRangePct = orbLow > 0 ? ((orbHigh - orbLow) / orbLow) * 100 : 0;

    let context: OrbContext;
    if (orbRangePct <= 0.8) context = "TIGHT";
    else if (orbRangePct <= 1.8) context = "NORMAL";
    else context = "WIDE";

    const postOrb = sessionCandles.filter((c) => {
      const p = istPartsFromShifted(c.time);
      const mins = p.h * 60 + p.m;
      return mins >= endMinute;
    });

    const lastSessionCandle = sessionCandles[sessionCandles.length - 1];
    const lastClose = lastSessionCandle.close;

    let brokeUp = false;
    let brokeDown = false;
    for (const c of postOrb) {
      if (c.high > orbHigh) brokeUp = true;
      if (c.low < orbLow) brokeDown = true;
    }

    let status: OrbStatus;
    if (postOrb.length === 0) {
      status = "PENDING";
    } else if (lastClose > orbHigh) {
      status = "BREAKOUT_UP";
    } else if (lastClose < orbLow) {
      status = "BREAKDOWN";
    } else if (brokeUp || brokeDown) {
      status = "FAILED_BREAKOUT";
    } else {
      status = "INSIDE_RANGE";
    }

    const distToHighPct =
      lastClose > 0 ? ((orbHigh - lastClose) / lastClose) * 100 : 0;
    const distToLowPct =
      lastClose > 0 ? ((lastClose - orbLow) / lastClose) * 100 : 0;

    let orbScore = Math.max(0, Math.min(100, 100 - orbRangePct * 40));
    if (status === "BREAKOUT_UP") orbScore = Math.min(100, orbScore + 15);
    if (status === "BREAKDOWN") orbScore = Math.min(100, orbScore + 5);

    perDay.push({
      dateKey,
      orbHigh,
      orbLow,
      orbMid,
      orbRangePct,
      context,
      status,
      orbScore,
      distToHighPct,
      distToLowPct,
      breakoutUp: brokeUp,
      breakoutDown: brokeDown,
      startTime: orbCandles[0].time,
      endTime: orbCandles[orbCandles.length - 1].time,
      firstRangeCandleTime: orbCandles[0].time,
      lastSessionCandleTime: lastSessionCandle.time,
      windowStartMin: startMinute,
      windowEndMin: endMinute,
    });
  }

  const current = perDay.find((d) => d.dateKey === sessionDate) || perDay[0] || null;

  if (!current) {
    return {
      ...emptyResult(
        minutes,
        windowLabel,
        `Opening range candles (${windowLabel}) not present for ${
          sessionDate || "any day"
        }.`
      ),
      availableDays,
      sessionDate,
    };
  }

  return {
    enabled: true,
    windowLabel,
    minutes,
    current,
    perDay,
    availableDays,
    sessionDate: current.dateKey,
    orbHigh: current.orbHigh,
    orbLow: current.orbLow,
    orbMid: current.orbMid,
    orbRangePct: current.orbRangePct,
    context: current.context,
    status: current.status,
    orbScore: current.orbScore,
    distToHighPct: current.distToHighPct,
    distToLowPct: current.distToLowPct,
    hasData: true,
  };
}