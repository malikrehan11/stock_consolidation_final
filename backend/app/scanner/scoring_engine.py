import pandas as pd
import numpy as np
from datetime import datetime, timedelta
import pytz


TIMEFRAME_MINUTES = {
    "5m": 5,
    "10m": 10,
    "15m": 15,
    "30m": 30,
    "1h": 60,
    "1d": 375,
}


def get_market_eta(hours_needed: float) -> str:
    """
    Calculates the actual future Date/Time taking into account market hours (9:15 to 15:30)
    and skipping weekends (Sat/Sun).
    """
    if hours_needed >= 999:
        return "No Cross"

    ist = pytz.timezone("Asia/Kolkata")
    now = datetime.now(ist)
    curr = now

    if curr.weekday() == 5:
        curr = (curr + timedelta(days=2)).replace(hour=9, minute=15, second=0, microsecond=0)
    elif curr.weekday() == 6:
        curr = (curr + timedelta(days=1)).replace(hour=9, minute=15, second=0, microsecond=0)
    elif curr.hour >= 15 or (curr.hour == 15 and curr.minute > 30):
        curr = (curr + timedelta(days=1)).replace(hour=9, minute=15, second=0, microsecond=0)
    elif curr.hour < 9 or (curr.hour == 9 and curr.minute < 15):
        curr = curr.replace(hour=9, minute=15, second=0, microsecond=0)

    if curr.weekday() == 5:
        curr = curr + timedelta(days=2)
    elif curr.weekday() == 6:
        curr = curr + timedelta(days=1)

    hours_remaining_today = 0.0
    if curr.hour < 15 or (curr.hour == 15 and curr.minute <= 30):
        market_close = curr.replace(hour=15, minute=30, second=0, microsecond=0)
        hours_remaining_today = max(0.0, (market_close - curr).total_seconds() / 3600.0)

    if hours_needed <= hours_remaining_today:
        eta = curr + timedelta(hours=hours_needed)
    else:
        hours_left_to_consume = hours_needed - hours_remaining_today
        days_needed = int(np.ceil(hours_left_to_consume / 6.25))

        curr = (curr + timedelta(days=1)).replace(hour=9, minute=15, second=0, microsecond=0)
        days_added = 0
        while days_added < days_needed:
            if curr.weekday() == 5:
                curr = curr + timedelta(days=2)
            elif curr.weekday() == 6:
                curr = curr + timedelta(days=1)
            else:
                days_added += 1
                if days_added < days_needed:
                    curr = curr + timedelta(days=1)

        hours_on_target_day = hours_left_to_consume % 6.25
        eta = curr + timedelta(hours=hours_on_target_day)

    return eta.strftime("%a %I:%M %p")


def _compute_ma_series(series: pd.Series, period: int, ma_type: str = "ema") -> pd.Series:
    if ma_type.lower() == "sma":
        return series.rolling(window=period, min_periods=period).mean()
    return series.ewm(span=period, adjust=False, min_periods=period).mean()


def _safe_float(val: float, default: float = 0.0) -> float:
    if pd.isna(val) or np.isinf(val):
        return default
    return float(val)


def calculate_consolidation_score(
    df: pd.DataFrame,
    timeframe: str = "5m",
    fast_period: int = 9,
    slow_period: int = 21,
    ma_type: str = "ema",
) -> dict:
    min_bars = max(30, slow_period + 5)
    if len(df) < min_bars:
        return {
            "score": 0,
            "price": 0.0,
            "pct_change": 0.0,
            "atr": 0.0,
            "bb_width_pct": 0.0,
            "volume_ratio": 1.0,
            "volume": 0,
            "support": 0.0,
            "resistance": 0.0,
            "duration": 0,
            "explanation": "Insufficient data",
            "days_to_cross": 999,
            "hours_to_cross": 999,
            "cross_status": "No Cross",
            "market_eta": "No Cross",
            "timeframe": timeframe,
            "ma_status": "NEUTRAL",
            "ma_spread_pct": 0.0,
            "bars_since_cross": None,
            "fast_ma": 0.0,
            "slow_ma": 0.0,
            "volume_expansion": 1.0,
        }

    df = df.tail(150).copy()
    close = df["close"].astype(float)
    high = df["high"].astype(float)
    low = df["low"].astype(float)
    volume = df["volume"].astype(float)

    # --- 1. INTRADAY MA CROSSOVER & CONVERGENCE DETECTION ---
    fast_ma = _compute_ma_series(close, fast_period, ma_type=ma_type)
    slow_ma = _compute_ma_series(close, slow_period, ma_type=ma_type)

    curr_fast = _safe_float(fast_ma.iloc[-1], _safe_float(close.iloc[-1]))
    curr_slow = _safe_float(slow_ma.iloc[-1], _safe_float(close.iloc[-1]))
    prev_fast = _safe_float(fast_ma.iloc[-2], curr_fast)
    prev_slow = _safe_float(slow_ma.iloc[-2], curr_slow)
    prev2_fast = _safe_float(fast_ma.iloc[-3], prev_fast)
    prev2_slow = _safe_float(slow_ma.iloc[-3], prev_slow)

    spread_series = ((fast_ma - slow_ma) / slow_ma.replace(0, np.nan)) * 100.0
    curr_spread_pct = _safe_float(spread_series.iloc[-1], 0.0)
    prev_spread_pct = _safe_float(spread_series.iloc[-2], curr_spread_pct)
    prev2_spread_pct = _safe_float(spread_series.iloc[-3], prev_spread_pct)

    intraday_avg_vol = _safe_float(volume.tail(20).mean(), 0.0)
    curr_vol = _safe_float(volume.iloc[-1], 0.0)
    volume_expansion = (curr_vol / intraday_avg_vol) if intraday_avg_vol > 0 else 1.0

    ma_status = "NEUTRAL"
    bars_since_cross = None

    # Check live cross within last 1-2 intraday candles
    bull_bar_0 = prev_fast <= prev_slow and curr_fast > curr_slow
    bull_bar_1 = prev2_fast <= prev2_slow and prev_fast > prev_slow and curr_fast > curr_slow
    bear_bar_0 = prev_fast >= prev_slow and curr_fast < curr_slow
    bear_bar_1 = prev2_fast >= prev2_slow and prev_fast < prev_slow and curr_fast < curr_slow

    is_converging_2_bars = (
        abs(curr_spread_pct) < abs(prev_spread_pct)
        and abs(prev_spread_pct) < abs(prev2_spread_pct)
    )

    if bull_bar_0:
        ma_status = "LIVE_BULLISH_CROSS"
        bars_since_cross = 0
    elif bull_bar_1:
        ma_status = "LIVE_BULLISH_CROSS"
        bars_since_cross = 1
    elif bear_bar_0:
        ma_status = "LIVE_BEARISH_CROSS"
        bars_since_cross = 0
    elif bear_bar_1:
        ma_status = "LIVE_BEARISH_CROSS"
        bars_since_cross = 1
    elif (
        curr_fast < curr_slow
        and -0.35 <= curr_spread_pct <= 0.0
        and is_converging_2_bars
        and curr_fast > prev_fast
    ):
        ma_status = "APPROACHING_BULLISH"
    elif (
        curr_fast > curr_slow
        and 0.0 <= curr_spread_pct <= 0.35
        and is_converging_2_bars
        and curr_fast < prev_fast
    ):
        ma_status = "APPROACHING_BEARISH"

    # Derive legacy/dashboard cross_status + ETA aligned to active timeframe
    fast_slope = curr_fast - prev_fast
    slow_slope = curr_slow - prev_slow
    diff = curr_fast - curr_slow
    slope_diff = fast_slope - slow_slope

    bar_minutes = TIMEFRAME_MINUTES.get(timeframe, 5)
    days_to_cross = 999.0
    hours_to_cross = 999.0
    cross_status = "No Cross"
    market_eta = "No Cross"

    if ma_status in ("LIVE_BULLISH_CROSS", "LIVE_BEARISH_CROSS"):
        cross_status = "Crossed"
        market_eta = f"Live {timeframe} Cross" if bars_since_cross == 0 else f"1 Bar Ago ({timeframe})"
        days_to_cross = 0.0
        hours_to_cross = 0.0
    elif ma_status in ("APPROACHING_BULLISH", "APPROACHING_BEARISH"):
        cross_status = "Imminent"
        bars_needed = abs(diff / slope_diff) if slope_diff != 0 else 2.0
        hours_to_cross = max(0.05, (bars_needed * bar_minutes) / 60.0)
        days_to_cross = hours_to_cross / 6.25
        market_eta = get_market_eta(hours_to_cross)
    elif slope_diff != 0:
        bars_to_cross = -diff / slope_diff
        if bars_to_cross > 0:
            hours_to_cross = (bars_to_cross * bar_minutes) / 60.0
            days_to_cross = hours_to_cross / 6.25
            cross_status = "Imminent" if bars_to_cross <= 6 else "Approaching"
            market_eta = get_market_eta(hours_to_cross)
        elif bars_to_cross < 0:
            cross_status = "Crossed"
            market_eta = "Already Crossed"

    # --- 2. CONSOLIDATION MATH ---
    recent_high = _safe_float(high.tail(20).max(), _safe_float(close.iloc[-1]))
    recent_low = _safe_float(low.tail(20).min(), _safe_float(close.iloc[-1]))
    current_price = _safe_float(close.iloc[-1], 0.0)

    price_range_pct = ((recent_high - recent_low) / current_price) if current_price > 0 else 0.0
    compression_score = max(0.0, 100.0 - (price_range_pct * 500.0))

    sma_20 = close.rolling(window=20).mean()
    std_20 = close.rolling(window=20).std()
    bbw = ((sma_20 + (std_20 * 2)) - (sma_20 - (std_20 * 2))) / sma_20.replace(0, np.nan)
    current_bbw = _safe_float(bbw.iloc[-1], 0.04)
    bb_score = max(0.0, min(100.0, (1.0 - (current_bbw - 0.02) / 0.10) * 100.0))

    tr = pd.concat(
        [high - low, (high - close.shift()).abs(), (low - close.shift()).abs()],
        axis=1,
    ).max(axis=1)
    atr_14 = tr.rolling(window=14).mean()
    atr_14_last = _safe_float(atr_14.iloc[-1], 0.0)
    atr_5_last = _safe_float(tr.rolling(window=5).mean().iloc[-1], atr_14_last)
    atr_ratio = (atr_5_last / atr_14_last) if atr_14_last > 0 else 1.0
    atr_score = max(0.0, min(100.0, (1.0 - atr_ratio) * 200.0))

    vol_20 = _safe_float(volume.tail(20).mean(), 0.0)
    vol_50 = _safe_float(volume.tail(50).mean(), vol_20)
    vol_ratio = (vol_20 / vol_50) if vol_50 > 0 else 1.0
    volume_score = max(0.0, min(100.0, (1.0 - (vol_ratio - 0.5) / 1.5) * 100.0))

    sma_last = _safe_float(sma_20.iloc[-1], current_price)
    distance_from_mean = (abs(current_price - sma_last) / sma_last) if sma_last > 0 else 0.0
    stability_score = max(0.0, min(100.0, (1.0 - (distance_from_mean - 0.005) / 0.045) * 100.0))

    duration = 0
    for i in range(len(bbw) - 1, -1, -1):
        val = bbw.iloc[i]
        if pd.notna(val) and val < 0.08:
            duration += 1
        else:
            break

    final_score = (
        (compression_score * 0.25)
        + (bb_score * 0.25)
        + (atr_score * 0.20)
        + (volume_score * 0.15)
        + (stability_score * 0.15)
    )

    explanation = (
        f"{timeframe} • {duration}b base. Range: {price_range_pct * 100:.1f}%. "
        f"MA Spread: {curr_spread_pct:+.2f}%. VolExp: {volume_expansion:.2f}x."
    )

    prev_close = _safe_float(close.iloc[-2], current_price)
    pct_change = (((current_price - prev_close) / prev_close) * 100.0) if prev_close > 0 else 0.0

    return {
        "score": round(final_score, 2),
        "price": round(current_price, 2),
        "pct_change": round(pct_change, 2),
        "atr": round(atr_14_last, 2),
        "bb_width_pct": round(current_bbw * 100, 2),
        "volume_ratio": round(vol_ratio, 2),
        "volume": int(curr_vol),
        "volume_expansion": round(volume_expansion, 2),
        "support": round(recent_low, 2),
        "resistance": round(recent_high, 2),
        "duration": duration,
        "explanation": explanation,
        "days_to_cross": round(days_to_cross, 1) if days_to_cross < 999 else 999,
        "hours_to_cross": round(hours_to_cross, 1) if hours_to_cross < 999 else 999,
        "cross_status": cross_status,
        "market_eta": market_eta,
        "timeframe": timeframe,
        "ma_status": ma_status,
        "ma_spread_pct": round(curr_spread_pct, 2),
        "bars_since_cross": bars_since_cross,
        "fast_ma": round(curr_fast, 2),
        "slow_ma": round(curr_slow, 2),
    }
