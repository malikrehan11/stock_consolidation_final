export interface CandleLike {
  time: number | string;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface OrbResult {
  hasData: boolean;
  windowLabel: string;
  orbHigh: number | null;
  orbLow: number | null;
  orbRangePct: number | null;
  context: "TIGHT" | "NORMAL" | "WIDE" | null;
  status:
    | "BREAKOUT_UP"
    | "BREAKDOWN"
    | "INSIDE_RANGE"
    | "FAILED_BREAKOUT"
    | "PENDING"
    | null;
  orbScore: number | null;
  distToHighPct: number | null;
  distToLowPct: number | null;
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

// Start time of the *second* bar → gives exactly the first-bar opening range window
function getOrbEndMinute(tf: string): { h: number; m: number } | null {
  switch (tf) {
    case "5m":
      return { h: 9, m: 20 };
    case "10m":
      return { h: 9, m: 25 };
    case "15m":
      return { h: 9, m: 30 };
    case "30m":
      return { h: 9, m: 45 };
    case "1h":
      return { h: 10, m: 15 };
    default:
      return null;
  }
}

export function computeOrb(data: CandleLike[], timeframe: string): OrbResult {
  const empty: OrbResult = {
    hasData: false,
    windowLabel: "",
    orbHigh: null,
    orbLow: null,
    orbRangePct: null,
    context: null,
    status: null,
    orbScore: null,
    distToHighPct: null,
    distToLowPct: null,
  };

  const endMin = getOrbEndMinute(timeframe);
  if (!endMin || data.length === 0) return empty;

  const numeric = data.filter(
    (c): c is CandleLike & { time: number } => typeof c.time === "number"
  );
  if (numeric.length === 0) return empty;

  const lastCandle = numeric[numeric.length - 1];
  const lastParts = istPartsFromShifted(lastCandle.time);
  const lastDateKey = `${lastParts.y}-${lastParts.mo}-${lastParts.day}`;

  const startMin = 9 * 60 + 15;
  const endMinute = endMin.h * 60 + endMin.m;

  const orbCandles = numeric.filter((c) => {
    const p = istPartsFromShifted(c.time);
    const key = `${p.y}-${p.mo}-${p.day}`;
    if (key !== lastDateKey) return false;
    const mins = p.h * 60 + p.m;
    return mins >= startMin && mins < endMinute;
  });

  const endLabel = `${String(endMin.h).padStart(2, "0")}:${String(
    endMin.m
  ).padStart(2, "0")}`;

  if (orbCandles.length === 0) {
    return {
      ...empty,
      windowLabel: `09:15–${endLabel}`,
      status: "PENDING",
    };
  }

  const orbHigh = Math.max(...orbCandles.map((c) => c.high));
  const orbLow = Math.min(...orbCandles.map((c) => c.low));
  const orbRangePct = ((orbHigh - orbLow) / orbHigh) * 100;

  let context: "TIGHT" | "NORMAL" | "WIDE";
  if (orbRangePct <= 0.8) context = "TIGHT";
  else if (orbRangePct <= 1.8) context = "NORMAL";
  else context = "WIDE";

  const postOrb = numeric.filter((c) => {
    const p = istPartsFromShifted(c.time);
    const key = `${p.y}-${p.mo}-${p.day}`;
    if (key !== lastDateKey) return false;
    const mins = p.h * 60 + p.m;
    return mins >= endMinute;
  });

  const lastClose = lastCandle.close;
  let brokeUp = false;
  let brokeDown = false;
  for (const c of postOrb) {
    if (c.high > orbHigh) brokeUp = true;
    if (c.low < orbLow) brokeDown = true;
  }

  let status: OrbResult["status"];
  if (lastClose > orbHigh) status = "BREAKOUT_UP";
  else if (lastClose < orbLow) status = "BREAKDOWN";
  else if (brokeUp || brokeDown) status = "FAILED_BREAKOUT";
  else status = "INSIDE_RANGE";

  const distToHighPct = ((orbHigh - lastClose) / lastClose) * 100;
  const distToLowPct = ((lastClose - orbLow) / lastClose) * 100;

  let orbScore = Math.max(0, Math.min(100, 100 - orbRangePct * 40));
  if (status === "BREAKOUT_UP") orbScore = Math.min(100, orbScore + 15);

  return {
    hasData: true,
    windowLabel: `09:15–${endLabel}`,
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