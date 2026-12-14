import asyncio
import time
from datetime import datetime
from fastapi import APIRouter, Depends, Query
import pandas as pd
from app.models.user import User
from app.api.v1.auth import get_current_user
from app.scanner.scoring_engine import calculate_consolidation_score
from app.market_data.providers.upstox_provider import (
    fetch_upstox_candles,
    fetch_batch_quotes,
    fetch_single_live_quote,
    is_nse_market_open_ist,
    IST_OFFSET_SECONDS,
    SYMBOL_MAP,
    COMPANY_NAME_MAP,
    STOCK_METADATA_MAP,
    SECTOR_LIST,
)
from app.market_data.providers.yfinance_provider import (
    fetch_yfinance_quotes,
    fetch_yfinance_candles,
)
from app.market_data.providers.sample_provider import generate_intraday_sample_df
from app.core.config import settings

router = APIRouter(prefix="/scanner", tags=["Scanner"])

SUPPORTED_TIMEFRAMES = {"5m", "10m", "15m", "30m", "1h", "1d"}
CROSSOVER_STATUSES = {
    "LIVE_BULLISH_CROSS",
    "APPROACHING_BULLISH",
    "LIVE_BEARISH_CROSS",
    "APPROACHING_BEARISH",
}


def normalize_timeframe(tf: str) -> str:
    cleaned = (tf or "5m").strip()
    if cleaned == "1D":
        return "1d"
    if cleaned == "1H":
        return "1h"
    return cleaned if cleaned in SUPPORTED_TIMEFRAMES else "5m"


def _build_stock_payload(symbol: str, metrics: dict, data_mode: str) -> dict:
    meta = STOCK_METADATA_MAP.get(symbol, {})
    name = meta.get("name") or COMPANY_NAME_MAP.get(symbol, f"{symbol} Ltd")
    return {
        "symbol": symbol,
        "name": name,
        "company_name": name,
        "sector": meta.get("sector", "Core Watchlist"),
        "priority": meta.get("priority", "P3 Standard"),
        "exchange": "NSE",
        **metrics,
        "data_mode": data_mode,
        "last_updated": datetime.now().isoformat(),
    }


def _build_quote_only_metrics(quote: dict, timeframe: str) -> dict:
    price = float(quote.get("price") or 0.0)
    high_p = float(quote.get("high") or price)
    low_p = float(quote.get("low") or price)
    range_pct = ((high_p - low_p) / price) if price > 0 else 0.0
    score = round(max(0.0, min(100.0, 100.0 - (range_pct * 500.0))), 2)

    return {
        "score": score,
        "price": round(price, 2),
        "pct_change": round(float(quote.get("pct_change") or 0.0), 2),
        "atr": round(max(0.0, high_p - low_p), 2),
        "bb_width_pct": round(range_pct * 100.0, 2),
        "volume_ratio": 1.0,
        "volume": int(quote.get("volume") or 0),
        "volume_expansion": 1.0,
        "support": round(low_p, 2),
        "resistance": round(high_p, 2),
        "duration": 1,
        "explanation": f"Live {timeframe} quote",
        "days_to_cross": 999,
        "hours_to_cross": 999,
        "cross_status": "No Cross",
        "market_eta": "No Cross",
        "timeframe": timeframe,
        "ma_status": "NEUTRAL",
        "ma_spread_pct": 0.0,
        "bars_since_cross": None,
        "fast_ma": round(price, 2),
        "slow_ma": round(price, 2),
    }


def _merge_quote_with_metrics(metrics: dict, quote: dict) -> dict:
    merged = dict(metrics)
    if quote.get("price", 0) > 0:
        merged["price"] = round(float(quote["price"]), 2)
    if "pct_change" in quote:
        merged["pct_change"] = round(float(quote["pct_change"]), 2)
    if quote.get("volume", 0) > 0:
        merged["volume"] = int(quote["volume"])
    return merged


def _compute_sectors_summary(stocks: list) -> list:
    summary = []
    for sector in SECTOR_LIST:
        sector_stocks = [s for s in stocks if s.get("sector") == sector]
        if not sector_stocks:
            continue

        avg_chg = sum(float(s.get("pct_change", 0.0)) for s in sector_stocks) / len(sector_stocks)
        advancers = sum(1 for s in sector_stocks if float(s.get("pct_change", 0.0)) > 0)
        decliners = sum(1 for s in sector_stocks if float(s.get("pct_change", 0.0)) < 0)
        crossover_count = sum(1 for s in sector_stocks if s.get("ma_status") in CROSSOVER_STATUSES)
        bullish_crossovers = sum(
            1 for s in sector_stocks if s.get("ma_status") in ("LIVE_BULLISH_CROSS", "APPROACHING_BULLISH")
        )
        top_stock = max(sector_stocks, key=lambda s: float(s.get("pct_change", 0.0)))

        summary.append({
            "sector": sector,
            "stock_count": len(sector_stocks),
            "avg_change_pct": round(avg_chg, 2),
            "advancers": advancers,
            "decliners": decliners,
            "crossover_count": crossover_count,
            "bullish_crossovers": bullish_crossovers,
            "top_gainer": {
                "symbol": top_stock["symbol"],
                "name": top_stock.get("name") or top_stock.get("company_name"),
                "pct_change": top_stock.get("pct_change", 0.0),
            },
        })

    summary.sort(key=lambda item: item["avg_change_pct"], reverse=True)
    return summary


def generate_simulated_data(tickers, timeframe: str = "5m"):
    results = []
    for symbol in tickers:
        df = generate_intraday_sample_df(symbol, timeframe=timeframe)
        metrics = calculate_consolidation_score(df, timeframe=timeframe)
        results.append(_build_stock_payload(symbol, metrics, "SIMULATED"))
    return results


@router.get("/top20")
async def get_top_20(
    timeframe: str = Query(default="5m"),
    current_user: User = Depends(get_current_user),
):
    tf = normalize_timeframe(timeframe)
    tickers = list(SYMBOL_MAP.keys())
    results = []
    data_mode = "SIMULATED"
    status_note = None
    use_live_data = bool(settings.PUBLIC_LIVE_MODE_ENABLED and settings.UPSTOX_ACCESS_TOKEN)

    if use_live_data:
        # 1. Fetch all 10 live quotes in a single Upstox batch call (3s cache)
        quotes, quote_err = await fetch_batch_quotes(tickers)

        if quotes:
            data_mode = "LIVE (PERSONAL USE ONLY)"
            # 2. Fetch full historical + today's intraday candles for all 10 stocks (45s cache)
            candle_results = await asyncio.gather(
                *[
                    fetch_upstox_candles(sym, tf, live_ltp=quotes[sym]["price"])
                    if sym in quotes
                    else asyncio.sleep(0, result=([], "Missing quote"))
                    for sym in tickers
                ]
            )

            for sym, (candles, c_err) in zip(tickers, candle_results):
                q = quotes.get(sym)
                if not q:
                    continue
                if candles and len(candles) >= 21:
                    df = pd.DataFrame(candles)
                    metrics = calculate_consolidation_score(df, timeframe=tf)
                    metrics = _merge_quote_with_metrics(metrics, q)
                else:
                    metrics = _build_quote_only_metrics(q, tf)
                    if c_err and not status_note:
                        status_note = c_err
                results.append(_build_stock_payload(sym, metrics, data_mode))
        else:
            # 3. Real NSE backup via yfinance if Upstox is temporarily rate-limited
            yf_quotes = await fetch_yfinance_quotes(tickers)
            if yf_quotes:
                data_mode = "NSE BACKUP (YFINANCE)"
                status_note = quote_err or "Upstox temporarily rate-limited. Serving real NSE backup quotes."
                yf_candle_lists = await asyncio.gather(
                    *[fetch_yfinance_candles(sym, tf) for sym in tickers if sym in yf_quotes]
                )
                yf_syms = [sym for sym in tickers if sym in yf_quotes]
                yf_candle_map = {
                    sym: c for sym, c in zip(yf_syms, yf_candle_lists) if c and len(c) >= 21
                }
                for sym in yf_syms:
                    q = yf_quotes[sym]
                    candles = yf_candle_map.get(sym)
                    if candles:
                        df = pd.DataFrame(candles)
                        metrics = calculate_consolidation_score(df, timeframe=tf)
                        metrics = _merge_quote_with_metrics(metrics, q)
                    else:
                        metrics = _build_quote_only_metrics(q, tf)
                    results.append(_build_stock_payload(sym, metrics, data_mode))
            else:
                status_note = quote_err or "Upstox live quotes temporarily unavailable."

    # Never inject synthetic dummy data when Upstox live mode is enabled and Upstox/backup returned data
    if not results and not use_live_data:
        results = generate_simulated_data(tickers, timeframe=tf)

    def sort_key(stock):
        status = stock.get("ma_status", "NEUTRAL")
        status_rank = {
            "LIVE_BULLISH_CROSS": 4,
            "APPROACHING_BULLISH": 3,
            "LIVE_BEARISH_CROSS": 2,
            "APPROACHING_BEARISH": 1,
            "NEUTRAL": 0,
        }.get(status, 0)
        priority_rank = {
            "P1 High": 3,
            "P2 Medium": 2,
            "P3 Standard": 1,
        }.get(stock.get("priority", "P3 Standard"), 1)
        vol_bonus = 1 if stock.get("volume_expansion", 1.0) >= 1.2 else 0
        bars_ago = stock.get("bars_since_cross")
        recency = (2 - bars_ago) if isinstance(bars_ago, int) else 0
        tightness_bonus = -abs(stock.get("ma_spread_pct", 0.0))
        return (status_rank, vol_bonus, recency, priority_rank, tightness_bonus, stock.get("score", 0))

    results.sort(key=sort_key, reverse=True)
    sectors_summary = _compute_sectors_summary(results)

    return {
        "timeframe": tf,
        "data_mode": data_mode,
        "error": status_note,
        "count": len(results),
        "stocks": results,
        "sectors_summary": sectors_summary,
    }


def _to_ist_chart_candles(candles: list) -> list:
    """Shift UTC Unix timestamps by +19800s (IST) for TradingView Lightweight Charts."""
    return [
        {
            "time": int(c["date"]) + IST_OFFSET_SECONDS,
            "open": c["open"],
            "high": c["high"],
            "low": c["low"],
            "close": c["close"],
        }
        for c in candles
    ]


@router.get("/candles/{symbol}")
async def get_stock_candles(
    symbol: str,
    timeframe: str = Query(default="5m"),
    current_user: User = Depends(get_current_user),
):
    tf = normalize_timeframe(timeframe)
    use_live_data = bool(settings.PUBLIC_LIVE_MODE_ENABLED and settings.UPSTOX_ACCESS_TOKEN)
    market_open = is_nse_market_open_ist()
    candles = []

    if use_live_data:
        quotes, _ = await fetch_batch_quotes([symbol])
        ltp = quotes.get(symbol, {}).get("price")
        candles, _ = await fetch_upstox_candles(symbol, tf, live_ltp=ltp)

    if candles:
        return {
            "symbol": symbol,
            "timeframe": tf,
            "data": _to_ist_chart_candles(candles),
            "mode": "LIVE",
            "market_open": market_open,
        }

    # Real NSE backup via yfinance if Upstox failed / rate-limited
    yf_candles = await fetch_yfinance_candles(symbol, tf)
    if yf_candles:
        return {
            "symbol": symbol,
            "timeframe": tf,
            "data": _to_ist_chart_candles(yf_candles),
            "mode": "NSE BACKUP",
            "market_open": market_open,
        }

    if use_live_data:
        return {
            "symbol": symbol,
            "timeframe": tf,
            "data": [],
            "mode": "UNAVAILABLE",
            "market_open": market_open,
        }

    df = generate_intraday_sample_df(symbol, timeframe=tf)
    chart_data = [
        {
            "time": int(pd.Timestamp(row["date"]).timestamp()) + IST_OFFSET_SECONDS,
            "open": round(float(row["open"]), 2),
            "high": round(float(row["high"]), 2),
            "low": round(float(row["low"]), 2),
            "close": round(float(row["close"]), 2),
        }
        for _, row in df.iterrows()
    ]
    return {
        "symbol": symbol,
        "timeframe": tf,
        "data": chart_data,
        "mode": "SIMULATED",
        "market_open": market_open,
    }


@router.get("/live-tick/{symbol}")
async def get_live_tick(
    symbol: str,
    current_user: User = Depends(get_current_user),
):
    use_live_data = bool(settings.PUBLIC_LIVE_MODE_ENABLED and settings.UPSTOX_ACCESS_TOKEN)
    market_open = is_nse_market_open_ist()

    if use_live_data:
        tick, _ = await fetch_single_live_quote(symbol)
        if tick:
            return {**tick, "mode": "LIVE", "market_open": market_open}

    yf_quotes = await fetch_yfinance_quotes([symbol])
    yf_q = yf_quotes.get(symbol)
    if yf_q:
        return {
            **yf_q,
            "timestamp": int(time.time()) + IST_OFFSET_SECONDS,
            "market_open": market_open,
            "mode": "NSE BACKUP",
        }

    return {
        "symbol": symbol,
        "price": None,
        "pct_change": None,
        "timestamp": int(time.time()) + IST_OFFSET_SECONDS,
        "market_open": market_open,
        "mode": "UNAVAILABLE",
    }
