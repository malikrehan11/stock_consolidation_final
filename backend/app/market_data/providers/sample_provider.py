import pandas as pd
import numpy as np
from datetime import datetime, timedelta
import pytz
from app.market_data.providers.upstox_provider import resample_ohlcv

IST_TZ = pytz.timezone("Asia/Kolkata")


def generate_intraday_sample_df(
    symbol: str,
    timeframe: str = "5m",
    sessions: int = 4,
    seed: int | None = None,
) -> pd.DataFrame:
    """Generate realistic multi-session OHLCV data and resample to the target timeframe."""
    rng = np.random.default_rng(seed if seed is not None else abs(hash(symbol)) % (2**32))

    if timeframe == "1d":
        dates = [datetime.now(IST_TZ) - timedelta(days=x) for x in range(90, 0, -1)]
        base_price = float(rng.uniform(120, 2800))
        rows = []
        for d in dates:
            ret = float(rng.normal(0.0005, 0.014))
            o = base_price
            c = max(5.0, o * (1 + ret))
            h = max(o, c) * (1 + abs(float(rng.normal(0, 0.008))))
            l = min(o, c) * (1 - abs(float(rng.normal(0, 0.008))))
            v = int(rng.integers(25000, 450000))
            rows.append({"date": d, "open": o, "high": h, "low": l, "close": c, "volume": v})
            base_price = c
        return pd.DataFrame(rows)

    # Generate 1m or 5m base intraday bars across recent trading days (9:15 - 15:30)
    bar_minutes = 1 if timeframe in ("5m", "10m", "15m") else 30
    bars_per_day = (375 // bar_minutes)
    timestamps = []
    day_cursor = datetime.now(IST_TZ).replace(hour=9, minute=15, second=0, microsecond=0)
    days_collected = []
    check_day = day_cursor
    while len(days_collected) < sessions:
        if check_day.weekday() < 5:
            days_collected.append(check_day)
        check_day -= timedelta(days=1)

    for session_start in reversed(days_collected):
        for i in range(bars_per_day):
            timestamps.append(session_start + timedelta(minutes=i * bar_minutes))

    base_price = float(rng.uniform(120, 2800))
    rows = []
    pattern_selector = abs(hash((symbol, timeframe))) % 5

    total = len(timestamps)
    bar_span_bars = 5 if timeframe == "5m" else (10 if timeframe == "10m" else (15 if timeframe == "15m" else 1))
    ramp_window = bar_span_bars * 4  # ~4 resampled bars at the tail

    for idx, ts in enumerate(timestamps):
        bars_from_end = (total - 1) - idx
        vol_mult = 1.0

        if pattern_selector == 0:
            # Deterministic tail inflection -> fresh LIVE_BULLISH_CROSS within last 1-2 resampled bars
            if bars_from_end > ramp_window * 2:
                shock = float(rng.normal(-0.0001, 0.0012))
            elif bars_from_end > int(bar_span_bars * 1.5):
                shock = -0.0005 / bar_span_bars
            else:
                shock = 0.011 / bar_span_bars
                vol_mult = 1.9
        elif pattern_selector == 1:
            # Deterministic convergence -> APPROACHING_BULLISH (-0.35% to 0.00%, converging 2+ bars)
            if bars_from_end > ramp_window * 2:
                shock = float(rng.normal(-0.0001, 0.0010))
            elif bars_from_end > bar_span_bars * 3:
                shock = -0.0012 / bar_span_bars
            else:
                shock = 0.0013 / bar_span_bars
                vol_mult = 1.25
        elif pattern_selector == 2:
            # Deterministic tail inflection -> LIVE_BEARISH_CROSS
            if bars_from_end > ramp_window * 2:
                shock = float(rng.normal(0.0001, 0.0012))
            elif bars_from_end > bar_span_bars * 2:
                shock = 0.0006 / bar_span_bars
            else:
                shock = -0.0042 / bar_span_bars
                vol_mult = 1.5
        else:
            shock = float(rng.normal(0.0, 0.0015 if bar_minutes == 1 else 0.0045))

        o = base_price
        c = max(2.0, o * (1 + shock))
        h = max(o, c) * (1 + abs(float(rng.normal(0, 0.0012))))
        l = min(o, c) * (1 - abs(float(rng.normal(0, 0.0012))))
        v = int(rng.integers(4000, 35000) * vol_mult)
        rows.append({"date": ts, "open": o, "high": h, "low": l, "close": c, "volume": v})
        base_price = c

    df = pd.DataFrame(rows).set_index("date")
    if timeframe in ("5m", "10m", "15m", "30m", "1h"):
        df = resample_ohlcv(df, timeframe)
    return df.reset_index()


class SampleProvider:
    def __init__(self, num_stocks=300, timeframe: str = "5m"):
        self.num_stocks = num_stocks
        self.timeframe = timeframe
        self.stocks = self._generate_mock_universe()

    def _generate_mock_universe(self):
        symbols = [
            "RELIANCE", "TCS", "HDFCBANK", "INFY", "ICICIBANK",
            "SBIN", "BHARTIARTL", "ITC", "LT", "KOTAKBANK",
        ]
        for i in range(10, self.num_stocks):
            symbols.append(f"STOCK{i}")

        stocks = []
        for idx, sym in enumerate(symbols):
            df = generate_intraday_sample_df(sym, timeframe=self.timeframe, seed=42 + idx)
            stocks.append({
                "symbol": sym,
                "exchange": "NSE",
                "company_name": f"{sym} Ltd",
                "data": df,
            })
        return stocks

    def get_all_data(self):
        return self.stocks
