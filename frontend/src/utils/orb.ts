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

export interface OrbResult {
  hasData: boolean;
  enabled: boolean;
  windowLabel: string;
  sessionDate: string | null;
  availableDays: string[];
  orbHigh: number | null;
  orbLow: number | null;
  orbRangePct: number | null;
  context: OrbContext | null;
  status: OrbStatus | null;
  orbScore: number | null;
  distToHighPct: number | null;
  distToLowPct: number | null;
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

function emptyResult(enabled: boolean): OrbResult {
  return {
    hasData: false,
    enabled,
    windowLabel: "",
    sessionDate: null,
    availableDays: [],
    orbHigh: null,
    orbLow: null,
    orbRangePct: null,
    context: null,
    status: null,
    orbScore: null,
    distToHighPct: null,
    distToLowPct: null,
  };
}

export function computeOrb(
  data: CandleLike[],
  timeframe: string,
  options: OrbOptions
): OrbResult {
  const enabled = options.enabled && timeframe !== "1d";
  if (!enabled) return emptyResult(false);

  const minutes = Math.max(1, Math.round(options.minutes || 15));
  const startMinute = 9 * 60 + 15; // 09:15 IST
  const endMinute = startMinute + minutes;
  const windowLabel = `${formatMinutes(startMinute)}–${formatMinutes(endMinute)}`;

  const numeric = (data || []).filter(
    (c): c is CandleLike & { time: number } => typeof c.time === "number"
  );

  if (numeric.length === 0) {
    return {
      ...emptyResult(true),
      windowLabel,
      message: "No intraday candles available for ORB.",
    };
  }

  // Group dates present in the candles (IST shifted timestamps)
  const daySet = new Set<string>();
  for (const c of numeric) {
    daySet.add(dateKeyFromParts(istPartsFromShifted(c.time)));
  }
  const availableDays = Array.from(daySet).sort().reverse();

  const requestedDay = options.day && options.day !== "latest" ? options.day : null;
  const sessionDate =
    requestedDay && availableDays.includes(requestedDay)
      ? requestedDay
      : availableDays[0] ?? null;

  if (!sessionDate) {
    return { ...emptyResult(true), windowLabel, message: "No trading day found." };
  }

  const sessionCandles = numeric.filter(
    (c) => dateKeyFromParts(istPartsFromShifted(c.time)) === sessionDate
  );

  const orbCandles = sessionCandles.filter((c) => {
    const p = istPartsFromShifted(c.time);
    const mins = p.h * 60 + p.m;
    return mins >= startMinute && mins < endMinute;
  });

  if (orbCandles.length === 0) {
    return {
      ...emptyResult(true),
      windowLabel,
      sessionDate,
      availableDays,
      status: "PENDING",
      message: `Opening range candles (${windowLabel}) not present for ${sessionDate}.`,
    };
  }

  const orbHigh = Math.max(...orbCandles.map((c) => c.high));
  const orbLow = Math.min(...orbCandles.map((c) => c.low));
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

  const distToHighPct = lastClose > 0 ? ((orbHigh - lastClose) / lastClose) * 100 : 0;
  const distToLowPct = lastClose > 0 ? ((lastClose - orbLow) / lastClose) * 100 : 0;

  let orbScore = Math.max(0, Math.min(100, 100 - orbRangePct * 40));
  if (status === "BREAKOUT_UP") orbScore = Math.min(100, orbScore + 15);
  if (status === "BREAKDOWN") orbScore = Math.min(100, orbScore + 5);

  return {
    hasData: true,
    enabled: true,
    windowLabel,
    sessionDate,
    availableDays,
    orbHigh,
    orbLow,
    orbRangePct,
    context,
    status,
    orbScore,
    distToHighPct,
    distToLowPct,
  };
}