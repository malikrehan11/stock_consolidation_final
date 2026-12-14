export type PriorityLevel = "P1 High" | "P2 Medium" | "P3 Standard";

export interface Stock {
  symbol: string;
  name?: string;
  company_name?: string;
  sector?: string;
  priority?: PriorityLevel | string;
  exchange?: string;
  price: number;
  pct_change: number;
  score: number;
  duration: number;
  atr: number;
  bb_width_pct: number;
  volume_ratio: number;
  volume?: number;
  volume_expansion?: number;
  support: number;
  resistance: number;
  explanation: string;
  days_to_cross: number;
  hours_to_cross: number;
  cross_status: string;
  market_eta: string;
  timeframe?: string;
  ma_status?: string;
  ma_spread_pct?: number;
  bars_since_cross?: number | null;
  fast_ma?: number;
  slow_ma?: number;
  data_mode?: string;
  last_updated?: string;
}

export interface SectorTopGainer {
  symbol: string;
  name?: string;
  pct_change: number;
}

export interface SectorSummary {
  sector: string;
  stock_count: number;
  avg_change_pct: number;
  advancers: number;
  decliners: number;
  crossover_count: number;
  bullish_crossovers: number;
  top_gainer: SectorTopGainer | null;
}

export type ColumnKey =
  | "sr"
  | "priority"
  | "stock_name"
  | "symbol"
  | "sector"
  | "close"
  | "pct_change"
  | "volume"
  | "ma_spread"
  | "range_pct"
  | "score"
  | "signal";

export type SortDirection = "asc" | "desc";

export interface ColumnDef {
  key: ColumnKey;
  label: string;
  align: "left" | "right" | "center";
  sortable: boolean;
}
