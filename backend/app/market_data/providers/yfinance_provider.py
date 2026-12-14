import asyncio
import time
from typing import Dict, List, Tuple
import pandas as pd
import yfinance as yf
from app.market_data.providers.upstox_provider import resample_ohlcv

_YF_QUOTE_CACHE_TTL = 15.0
_YF_CANDLE_CACHE_TTL = 60.0

_yf_quote_cache_ts: float = 0.0
_yf_quote_cache: Dict[str, Dict] = {}
_yf_quote_lock = asyncio.Lock()
_yf_candle_cache: Dict[Tuple[str, str], Tuple[float, List[Dict]]] = {}


def _download_yf_quotes_sync(symbols: List[str]) -> Dict[str, Dict]:
    tickers = [f"{s}.NS" for s in symbols]
    if not tickers:
        return {}

    df = yf.download(
        tickers=" ".join(tickers),
        period="5d",
        interval="1d",
        group_by="ticker",
        progress=False,
        threads=True,
        auto_adjust=False,
    )
    if df is None or df.empty:
        return {}

    results: Dict[str, Dict] = {}
    is_multi = isinstance(df.columns, pd.MultiIndex)

    for sym in symbols:
        yf_sym = f"{sym}.NS"
        try:
            sub = df[yf_sym] if is_multi else df
            if sub is None or sub.empty:
                continue
            sub = sub.dropna(subset=["Close"])
            if sub.empty:
                continue

            last_row = sub.iloc[-1]
            prev_row = sub.iloc[-2] if len(sub) >= 2 else last_row

            last_price = float(last_row["Close"])
            prev_close = float(prev_row["Close"])
            open_p = float(last_row["Open"]) if pd.notna(last_row["Open"]) else last_price
            high_p = float(last_row["High"]) if pd.notna(last_row["High"]) else last_price
            low_p = float(last_row["Low"]) if pd.notna(last_row["Low"]) else last_price
            vol = int(last_row["Volume"]) if pd.notna(last_row["Volume"]) else 0
            pct_chg = (((last_price - prev_close) / prev_close) * 100.0) if prev_close > 0 else 0.0

            results[sym] = {
                "symbol": sym,
                "price": round(last_price, 2),
                "pct_change": round(pct_chg, 2),
                "open": round(open_p, 2),
                "high": round(high_p, 2),
                "low": round(low_p, 2),
                "close": round(last_price, 2),
                "prev_close": round(prev_close, 2),
                "volume": vol,
            }
        except Exception:
            continue

    return results


async def fetch_yfinance_quotes(symbols: List[str]) -> Dict[str, Dict]:
    """Fetch real NSE quote snapshots via Yahoo Finance ({SYMBOL}.NS), cached for 15s."""
    global _yf_quote_cache_ts, _yf_quote_cache

    now = time.monotonic()
    if _yf_quote_cache and (now - _yf_quote_cache_ts) < _YF_QUOTE_CACHE_TTL:
        return {s: _yf_quote_cache[s] for s in symbols if s in _yf_quote_cache}

    async with _yf_quote_lock:
        now = time.monotonic()
        if _yf_quote_cache and (now - _yf_quote_cache_ts) < _YF_QUOTE_CACHE_TTL:
            return {s: _yf_quote_cache[s] for s in symbols if s in _yf_quote_cache}

        try:
            data = await asyncio.to_thread(_download_yf_quotes_sync, symbols)
            if data:
                _yf_quote_cache = data
                _yf_quote_cache_ts = time.monotonic()
            return data
        except Exception:
            return {}


def _fetch_yf_candles_sync(symbol: str, timeframe: str) -> List[Dict]:
    period = "5d"
    interval = "5m"
    needs_resample = False

    if timeframe == "5m":
        period, interval = "5d", "5m"
    elif timeframe == "10m":
        period, interval = "5d", "5m"
        needs_resample = True
    elif timeframe == "15m":
        period, interval = "5d", "15m"
    elif timeframe == "30m":
        period, interval = "15d", "30m"
    elif timeframe == "1h":
        period, interval = "1mo", "60m"
    elif timeframe == "1d":
        period, interval = "6mo", "1d"

    ticker = yf.Ticker(f"{symbol}.NS")
    df = ticker.history(period=period, interval=interval, auto_adjust=False)
    if df is None or df.empty:
        return []

    df = df.rename(
        columns={
            "Open": "open",
            "High": "high",
            "Low": "low",
            "Close": "close",
            "Volume": "volume",
        }
    )
    for col in ["open", "high", "low", "close", "volume"]:
        if col not in df.columns:
            return []
        df[col] = pd.to_numeric(df[col], errors="coerce")

    df = df.dropna(subset=["open", "high", "low", "close"])
    if df.empty:
        return []

    if needs_resample:
        df = resample_ohlcv(df, "10m")

    candles: List[Dict] = []
    for ts, row in df.iterrows():
        candles.append({
            "date": int(pd.Timestamp(ts).timestamp()),
            "open": round(float(row["open"]), 2),
            "high": round(float(row["high"]), 2),
            "low": round(float(row["low"]), 2),
            "close": round(float(row["close"]), 2),
            "volume": int(row["volume"]) if pd.notna(row["volume"]) else 0,
        })
    return candles


async def fetch_yfinance_candles(symbol: str, timeframe: str = "5m") -> List[Dict]:
    """Fetch real NSE historical/intraday candles via Yahoo Finance, cached for 60s."""
    entry = _yf_candle_cache.get((symbol, timeframe))
    if entry and (time.monotonic() - entry[0]) < _YF_CANDLE_CACHE_TTL:
        return entry[1]

    try:
        candles = await asyncio.to_thread(_fetch_yf_candles_sync, symbol, timeframe)
        if candles:
            _yf_candle_cache[(symbol, timeframe)] = (time.monotonic(), candles)
        return candles
    except Exception:
        return []
