import asyncio
import time
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Tuple
from urllib.parse import quote
import httpx
import pandas as pd
import pytz
from app.core.config import settings

IST_TZ = pytz.timezone("Asia/Kolkata")
IST_OFFSET_SECONDS = 19800  # UTC + 5h 30m for TradingView Lightweight Charts

# ============================================================
# FULL STOCK UNIVERSE DEFS
# Tuple: (NSE Symbol, Company Name, Sector, Priority, ISIN)
# ============================================================
ORIGINAL_STOCK_DEFS: List[Tuple[str, str, str, str, str]] = [
    # --- Original 10 Core Stocks ---
    ("RELIANCE", "Reliance Industries Ltd", "Energy & Conglomerate", "P1 High", "INE002A01018"),
    ("HDFCBANK", "HDFC Bank Ltd", "Banking & NBFC", "P1 High", "INE040A01034"),
    ("KFINTECH", "KFin Technologies Ltd", "Financial Services", "P1 High", "INE138Y01010"),
    ("ITC", "ITC Limited", "Consumer & FMCG", "P1 High", "INE154A01025"),
    ("SWIGGY", "Swiggy Ltd", "Consumer & Tech", "P1 High", "INE00H001014"),
    ("SUZLON", "Suzlon Energy Ltd", "Power & Renewables", "P2 Medium", "INE040H01021"),
    ("RPOWER", "Reliance Power Ltd", "Power & Renewables", "P2 Medium", "INE614G01033"),
    ("PFOCUS", "Prime Focus Limited", "Media & Entertainment", "P2 Medium", "INE367G01038"),
    ("TATASILV", "Tata Silver ETF", "ETF & Commodities", "P3 Standard", "INE081A01020"),
    ("MID150CASE", "Mirae Asset Nifty Midcap 150 ETF", "ETF & Commodities", "P3 Standard", "INF204KB17I5"),

    # --- Earlier Micro/Small Cap Additions ---
    ("ORCHASP", "Orchasp Ltd", "IT & Technology", "P3 Standard", "INE215B01022"),
    ("SGLRES", "SGL Resources Ltd", "Energy & Conglomerate", "P3 Standard", "INE967B01028"),
    ("TECILCHEM", "Tecil Chemicals & Hydro Power Ltd", "Chemicals", "P3 Standard", "INE014B01011"),
    ("SKCIL", "SKCIL Ltd", "Building Materials", "P3 Standard", "INE260E01014"),
    ("SVGLOBAL", "SV Global Mill Ltd", "Textiles", "P3 Standard", "INE159L01013"),
    ("AFIL", "Akme Fintrade (India) Ltd", "Financial Services", "P3 Standard", "INE916Y01027"),
    ("SGRL", "Shree Ganesh Remedies Ltd", "Pharma & Healthcare", "P3 Standard", "INE414Y01015"),
    ("DJML", "DJ Mediaprint & Logistics Ltd", "Logistics", "P3 Standard", "INE0B1K01014"),
    ("KALYANIFRG", "Kalyani Forge Ltd", "Auto & Auto Ancillaries", "P3 Standard", "INE314G01014"),
    ("MBLINFRA", "MBL Infrastructures Ltd", "Infrastructure", "P3 Standard", "INE912H01013"),
    ("DCW", "DCW Ltd", "Chemicals", "P3 Standard", "INE500A01029"),
    ("HIKAL", "Hikal Ltd", "Pharma & Healthcare", "P3 Standard", "INE475B01022"),
    ("FAZE3Q", "Faze Three Ltd", "Textiles", "P3 Standard", "INE963C01033"),
    ("DBREALTY", "D B Realty Ltd", "Real Estate", "P2 Medium", "INE879I01012"),
    ("SFCTECH", "SFC Technologies Ltd", "IT & Technology", "P3 Standard", "INE0PKN01028"),
    ("TMCINDIA", "TMC India Ltd", "Financial Services", "P3 Standard", "INE1EKW01013"),
    ("ZETWERK", "Zetwerk Manufacturing Businesses Ltd", "Capital Goods", "P2 Medium", "INE09PO01019"),
    ("BANCOINDIA", "Banco Products (India) Ltd", "Auto & Auto Ancillaries", "P3 Standard", "INE213C01025"),
    ("HPL", "HPL Electric & Power Ltd", "Electricals", "P3 Standard", "INE495S01016"),

    # ============================================================
    # NEW 75 STOCKS BY SECTOR
    # ============================================================

    # --- 1. Banking & NBFC (1-15) ---
    ("IDFCFIRSTB", "IDFC First Bank Ltd", "Banking & NBFC", "P1 High", "INE092T01019"),
    ("FEDERALBNK", "Federal Bank Ltd", "Banking & NBFC", "P1 High", "INE171A01029"),
    ("BANDHANBNK", "Bandhan Bank Ltd", "Banking & NBFC", "P1 High", "INE545U01014"),
    ("RBLBANK", "RBL Bank Ltd", "Banking & NBFC", "P1 High", "INE976G01028"),
    ("CUB", "City Union Bank Ltd", "Banking & NBFC", "P2 Medium", "INE491A01021"),
    ("KARURVYSYA", "Karur Vysya Bank Ltd", "Banking & NBFC", "P2 Medium", "INE036D01028"),
    ("EQUITASBNK", "Equitas Small Finance Bank Ltd", "Banking & NBFC", "P2 Medium", "INE063P01018"),
    ("UJJIVANSFB", "Ujjivan Small Finance Bank Ltd", "Banking & NBFC", "P2 Medium", "INE551W01018"),
    ("AUBANK", "AU Small Finance Bank Ltd", "Banking & NBFC", "P1 High", "INE949L01017"),
    ("CREDITACC", "CreditAccess Grameen Ltd", "Banking & NBFC", "P2 Medium", "INE741K01010"),
    ("MANAPPURAM", "Manappuram Finance Ltd", "Banking & NBFC", "P2 Medium", "INE522D01027"),
    ("PNBHOUSING", "PNB Housing Finance Ltd", "Banking & NBFC", "P2 Medium", "INE572E01012"),
    ("AAVAS", "Aavas Financiers Ltd", "Banking & NBFC", "P2 Medium", "INE216P01012"),
    ("APTUS", "Aptus Value Housing Finance India Ltd", "Banking & NBFC", "P2 Medium", "INE852O01025"),
    ("SBFC", "SBFC Finance Ltd", "Banking & NBFC", "P2 Medium", "INE423Y01016"),

    # --- 2. Financial Services (16-30) ---
    ("BSE", "BSE Ltd", "Financial Services", "P1 High", "INE118H01025"),
    ("CDSL", "Central Depository Services (India) Ltd", "Financial Services", "P1 High", "INE736A01011"),
    ("ANGELONE", "Angel One Ltd", "Financial Services", "P1 High", "INE732I01021"),
    ("MCX", "Multi Commodity Exchange of India Ltd", "Financial Services", "P1 High", "INE745G01043"),
    ("CAMS", "Computer Age Management Services Ltd", "Financial Services", "P2 Medium", "INE596I01020"),
    ("NUVAMA", "Nuvama Wealth Management Ltd", "Financial Services", "P2 Medium", "INE531F01023"),
    ("360ONE", "360 ONE WAM Ltd", "Financial Services", "P2 Medium", "INE466L01038"),
    ("ABCAPITAL", "Aditya Birla Capital Ltd", "Financial Services", "P1 High", "INE674K01013"),
    ("5PAISA", "5paisa Capital Ltd", "Financial Services", "P3 Standard", "INE618L01018"),
    ("PRUDENT", "Prudent Corporate Advisory Services Ltd", "Financial Services", "P2 Medium", "INE00F201020"),
    ("MOTILALOFS", "Motilal Oswal Financial Services Ltd", "Financial Services", "P2 Medium", "INE338I01027"),
    ("FINOPB", "Fino Payments Bank Ltd", "Financial Services", "P3 Standard", "INE02NC01014"),
    ("GROWW", "Billionbrains Garage Ventures Ltd", "Financial Services", "P2 Medium", "INE0KXW01018"),

    # --- 3. Auto & Auto Ancillaries (31-45) ---
    ("ATHERENERG", "Ather Energy Ltd", "Auto & Auto Ancillaries", "P2 Medium", "INE1BW401016"),
    ("SONACOMS", "Sona BLW Precision Forgings Ltd", "Auto & Auto Ancillaries", "P1 High", "INE073V01015"),
    ("ENDURANCE", "Endurance Technologies Ltd", "Auto & Auto Ancillaries", "P2 Medium", "INE913H01017"),
    ("JBMA", "JBM Auto Ltd", "Auto & Auto Ancillaries", "P2 Medium", "INE927D01044"),
    ("OLECTRA", "Olectra Greentech Ltd", "Auto & Auto Ancillaries", "P2 Medium", "INE260D01016"),
    ("EXIDEIND", "Exide Industries Ltd", "Auto & Auto Ancillaries", "P1 High", "INE042A01014"),
    ("ARE&M", "Amara Raja Energy & Mobility Ltd", "Auto & Auto Ancillaries", "P1 High", "INE885A01032"),
    ("CEATLTD", "CEAT Ltd", "Auto & Auto Ancillaries", "P2 Medium", "INE482A01020"),
    ("JKTYRE", "JK Tyre & Industries Ltd", "Auto & Auto Ancillaries", "P2 Medium", "INE573A01042"),
    ("SUPRAJIT", "Suprajit Engineering Ltd", "Auto & Auto Ancillaries", "P2 Medium", "INE399C01011"),
    ("FIEMIND", "FIEM Industries Ltd", "Auto & Auto Ancillaries", "P2 Medium", "INE737H01014"),
    ("PRICOLLTD", "Pricol Ltd", "Auto & Auto Ancillaries", "P2 Medium", "INE726V01018"),
    ("BELRISE", "Belrise Industries Ltd", "Auto & Auto Ancillaries", "P2 Medium", "INE1B8L01018"),
    ("CRAFTSMAN", "Craftsman Automation Ltd", "Auto & Auto Ancillaries", "P2 Medium", "INE331Z01018"),

    # --- 4. IT & Technology (46-60) ---
    ("KPITTECH", "KPIT Technologies Ltd", "IT & Technology", "P1 High", "INE04I401011"),
    ("PERSISTENT", "Persistent Systems Ltd", "IT & Technology", "P1 High", "INE262H01021"),
    ("COFORGE", "Coforge Ltd", "IT & Technology", "P1 High", "INE591G01025"),
    ("HAPPSTMNDS", "Happiest Minds Technologies Ltd", "IT & Technology", "P2 Medium", "INE419U01012"),
    ("ZENSARTECH", "Zensar Technologies Ltd", "IT & Technology", "P2 Medium", "INE520A01027"),
    ("BSOFT", "Birlasoft Ltd", "IT & Technology", "P2 Medium", "INE836A01035"),
    ("CYIENT", "Cyient Ltd", "IT & Technology", "P2 Medium", "INE136B01020"),
    ("SONATSOFTW", "Sonata Software Ltd", "IT & Technology", "P2 Medium", "INE269A01021"),
    ("INTELLECT", "Intellect Design Arena Ltd", "IT & Technology", "P2 Medium", "INE306R01017"),
    ("NEWGEN", "Newgen Software Technologies Ltd", "IT & Technology", "P2 Medium", "INE619B01017"),
    ("TANLA", "Tanla Platforms Ltd", "IT & Technology", "P2 Medium", "INE483C01032"),
    ("RATEGAIN", "RateGain Travel Technologies Ltd", "IT & Technology", "P2 Medium", "INE0Q3D01019"),
    ("MOSCHIP", "MosChip Technologies Ltd", "IT & Technology", "P3 Standard", "INE935B01025"),
    ("NETWEB", "Netweb Technologies India Ltd", "IT & Technology", "P2 Medium", "INE0Q3D01027"),
    ("SAGILITY", "Sagility India Ltd", "IT & Technology", "P2 Medium", "INE07L901029"),

    # --- 5. Pharma & Healthcare (61-75) ---
    ("LAURUSLABS", "Laurus Labs Ltd", "Pharma & Healthcare", "P1 High", "INE947A01014"),
    ("GRANULES", "Granules India Ltd", "Pharma & Healthcare", "P2 Medium", "INE101D01020"),
    ("NATCOPHARM", "Natco Pharma Ltd", "Pharma & Healthcare", "P2 Medium", "INE987B01026"),
    ("AJANTAPHARM", "Ajanta Pharma Ltd", "Pharma & Healthcare", "P2 Medium", "INE031B01049"),
    ("AARTIDRUGS", "Aarti Drugs Ltd", "Pharma & Healthcare", "P2 Medium", "INE767A01016"),
    ("NEULANDLAB", "Neuland Laboratories Ltd", "Pharma & Healthcare", "P2 Medium", "INE794B01026"),
    ("CAPLIPOINT", "Caplin Point Laboratories Ltd", "Pharma & Healthcare", "P2 Medium", "INE475E01026"),
    ("SYNGENE", "Syngene International Ltd", "Pharma & Healthcare", "P1 High", "INE398R01022"),
    ("METROPOLIS", "Metropolis Healthcare Ltd", "Pharma & Healthcare", "P2 Medium", "INE112L01020"),
    ("KIMS", "Krishna Institute of Medical Sciences Ltd", "Pharma & Healthcare", "P2 Medium", "INE967B01020"),
    ("MEDANTA", "Global Health Ltd", "Pharma & Healthcare", "P2 Medium", "INE474Q01031"),
    ("SAILIFE", "Sai Life Sciences Ltd", "Pharma & Healthcare", "P2 Medium", "INE11GQ01016"),
    ("JBCHEPHARM", "JB Chemicals & Pharmaceuticals Ltd", "Pharma & Healthcare", "P2 Medium", "INE572A01036"),
    ("MARKSANS", "Marksans Pharma Ltd", "Pharma & Healthcare", "P3 Standard", "INE750C01026"),
    ("ERIS", "Eris Lifesciences Ltd", "Pharma & Healthcare", "P2 Medium", "INE582L01021"),
]

# Deduplicate while preserving order
_seen_syms = set()
DEDUPED_DEFS: List[Tuple[str, str, str, str, str]] = []
for _item in ORIGINAL_STOCK_DEFS:
    if _item[0] not in _seen_syms:
        _seen_syms.add(_item[0])
        DEDUPED_DEFS.append(_item)
ORIGINAL_STOCK_DEFS = DEDUPED_DEFS

STOCK_METADATA_MAP: Dict[str, Dict[str, str]] = {}
SYMBOL_MAP: Dict[str, str] = {}
COMPANY_NAME_MAP: Dict[str, str] = {}
REVERSE_SYMBOL_MAP: Dict[str, str] = {}
SECTOR_LIST: List[str] = []

for _sym, _name, _sector, _priority, _isin in ORIGINAL_STOCK_DEFS:
    _key = f"NSE_EQ|{_isin}"
    STOCK_METADATA_MAP[_sym] = {
        "symbol": _sym,
        "name": _name,
        "sector": _sector,
        "priority": _priority,
        "instrument_key": _key,
    }
    SYMBOL_MAP[_sym] = _key
    COMPANY_NAME_MAP[_sym] = _name
    REVERSE_SYMBOL_MAP[_key] = _sym
    if _sector not in SECTOR_LIST:
        SECTOR_LIST.append(_sector)

RESAMPLE_SPECS = {
    "5m": ("5min", None),
    "10m": ("10min", "5min"),
    "15m": ("15min", None),
    "30m": ("30min", "15min"),
    "1h": ("60min", "15min"),
}

# In-memory TTL caches & gentle pacing
_QUOTE_CACHE_TTL = 3.0
_SINGLE_TICK_CACHE_TTL = 1.0
_CANDLE_CACHE_TTL = 45.0
_COOLDOWN_SECONDS = 30.0

_quote_cache_ts: float = 0.0
_quote_cache_data: Dict[str, Dict] = {}
_quote_lock = asyncio.Lock()

_single_tick_cache: Dict[str, Tuple[float, Dict]] = {}
_single_tick_locks: Dict[str, asyncio.Lock] = {}

_candle_cache: Dict[Tuple[str, str], Tuple[float, List[Dict]]] = {}
_candle_semaphore = asyncio.Semaphore(4)
_candle_pace_lock = asyncio.Lock()
_last_candle_req_ts: float = 0.0
_upstox_cooldown_until: float = 0.0


def is_nse_market_open_ist() -> bool:
    """Return True if NSE equity market is currently open (Mon-Fri 09:15-15:30 IST)."""
    now_ist = datetime.now(IST_TZ)
    if now_ist.weekday() >= 5:
        return False
    mins = now_ist.hour * 60 + now_ist.minute
    return 555 <= mins < 930


def _clean_upstox_error(status_code: int, body_text: str) -> str:
    if status_code == 429 or "1015" in body_text or "rate limit" in body_text.lower():
        return "Upstox API rate-limited (HTTP 429). Retrying shortly."
    if status_code == 401:
        return "Upstox access token expired or unauthorized (HTTP 401)."
    return f"Upstox API unavailable (HTTP {status_code})."


def is_upstox_in_cooldown() -> bool:
    return time.monotonic() < _upstox_cooldown_until


def resample_ohlcv(df: pd.DataFrame, timeframe: str) -> pd.DataFrame:
    """Resample OHLCV dataframe into NSE-aligned intraday intervals."""
    spec = RESAMPLE_SPECS.get(timeframe)
    if not spec or df.empty:
        return df
    rule, offset = spec
    resampler = df.resample(rule, offset=offset) if offset else df.resample(rule)
    return (
        resampler.agg({
            "open": "first",
            "high": "max",
            "low": "min",
            "close": "last",
            "volume": "sum",
        })
        .dropna()
    )


def get_cached_candles(symbol: str, timeframe: str) -> Optional[List[Dict]]:
    entry = _candle_cache.get((symbol, timeframe))
    if not entry:
        return None
    ts, candles = entry
    if (time.monotonic() - ts) < _CANDLE_CACHE_TTL:
        return candles
    return None


def _parse_upstox_quote_item(sym: str, item: dict) -> dict:
    last_price = float(item.get("last_price") or 0.0)
    ohlc = item.get("ohlc") or {}
    open_p = float(ohlc.get("open") or last_price)
    high_p = float(ohlc.get("high") or last_price)
    low_p = float(ohlc.get("low") or last_price)
    close_p = float(ohlc.get("close") or last_price)

    net_change = item.get("net_change")
    if net_change is not None:
        net_chg = float(net_change)
        prev_close = last_price - net_chg
    else:
        prev_close = close_p
        net_chg = last_price - prev_close

    pct_change = ((net_chg / prev_close) * 100.0) if prev_close > 0 else 0.0
    volume = int(item.get("volume") or 0)

    return {
        "symbol": sym,
        "company_name": COMPANY_NAME_MAP.get(sym, f"{sym} Ltd"),
        "sector": STOCK_METADATA_MAP.get(sym, {}).get("sector", "Others"),
        "instrument_token": item.get("instrument_token") or SYMBOL_MAP[sym],
        "price": round(last_price, 2),
        "pct_change": round(pct_change, 2),
        "open": round(open_p, 2),
        "high": round(high_p, 2),
        "low": round(low_p, 2),
        "close": round(close_p, 2),
        "prev_close": round(prev_close, 2),
        "volume": volume,
        "timestamp": int(time.time()) + IST_OFFSET_SECONDS,
        "market_open": is_nse_market_open_ist(),
    }


async def fetch_batch_quotes(symbols: Optional[List[str]] = None) -> Tuple[Dict[str, Dict], Optional[str]]:
    """
    Fetch live market quotes for all stocks in chunked batch Upstox requests
    (chunked by 100 instruments), cached for 3 seconds.
    """
    global _quote_cache_ts, _quote_cache_data, _upstox_cooldown_until

    now = time.monotonic()
    if _quote_cache_data and (now - _quote_cache_ts) < _QUOTE_CACHE_TTL:
        if symbols is None:
            return dict(_quote_cache_data), None
        return {s: _quote_cache_data[s] for s in symbols if s in _quote_cache_data}, None

    if now < _upstox_cooldown_until:
        return {}, "Upstox rate-limit cooldown active."

    async with _quote_lock:
        now = time.monotonic()
        if _quote_cache_data and (now - _quote_cache_ts) < _QUOTE_CACHE_TTL:
            if symbols is None:
                return dict(_quote_cache_data), None
            return {s: _quote_cache_data[s] for s in symbols if s in _quote_cache_data}, None

        all_syms = list(SYMBOL_MAP.keys())
        headers = {
            "Accept": "application/json",
            "Authorization": f"Bearer {settings.UPSTOX_ACCESS_TOKEN}",
        }

        merged_quotes: Dict[str, Dict] = {}
        error_msg: Optional[str] = None

        chunk_size = 100
        for i in range(0, len(all_syms), chunk_size):
            chunk_syms = all_syms[i:i + chunk_size]
            keys_param = ",".join(SYMBOL_MAP[s] for s in chunk_syms)
            url = f"https://api.upstox.com/v2/market-quote/quotes?instrument_key={quote(keys_param, safe=',')}"

            try:
                async with httpx.AsyncClient(timeout=12.0) as client:
                    res = await client.get(url, headers=headers)
                    if res.status_code == 429:
                        await asyncio.sleep(0.8)
                        res = await client.get(url, headers=headers)

                    if res.status_code != 200:
                        if res.status_code == 429:
                            _upstox_cooldown_until = time.monotonic() + _COOLDOWN_SECONDS
                        error_msg = _clean_upstox_error(res.status_code, res.text)
                    else:
                        payload = res.json().get("data", {})
                        if isinstance(payload, dict):
                            for outer_key, item in payload.items():
                                if not isinstance(item, dict):
                                    continue
                                inst_token = item.get("instrument_token")
                                sym = REVERSE_SYMBOL_MAP.get(inst_token)
                                if not sym and ":" in outer_key:
                                    candidate = outer_key.split(":", 1)[1].strip()
                                    if candidate in SYMBOL_MAP:
                                        sym = candidate
                                if not sym:
                                    tsym = (item.get("trading_symbol") or "").upper()
                                    if tsym in SYMBOL_MAP:
                                        sym = tsym
                                if sym:
                                    merged_quotes[sym] = _parse_upstox_quote_item(sym, item)
            except Exception as e:
                error_msg = f"Upstox connection error: {str(e)[:80]}"

            if i + chunk_size < len(all_syms):
                await asyncio.sleep(0.15)

        if merged_quotes:
            _quote_cache_data = merged_quotes
            _quote_cache_ts = time.monotonic()

        if error_msg and not merged_quotes:
            return {}, error_msg

        if symbols is None:
            return merged_quotes, error_msg
        return {s: merged_quotes[s] for s in symbols if s in merged_quotes}, error_msg


async def fetch_live_ltp() -> Dict[str, float]:
    """Fetches real-time Last Traded Price using the batched quote cache."""
    quotes, _ = await fetch_batch_quotes()
    return {
        SYMBOL_MAP[sym]: q["price"]
        for sym, q in quotes.items()
        if sym in SYMBOL_MAP
    }


async def fetch_single_live_quote(symbol: str) -> Tuple[Optional[Dict], Optional[str]]:
    """
    Lightweight 1-second TTL cached single-symbol quote from Upstox
    /v2/market-quote/quotes for smooth real-time chart tick updates.
    """
    global _upstox_cooldown_until

    instrument_key = SYMBOL_MAP.get(symbol)
    if not instrument_key:
        return None, f"Missing ISIN for {symbol}"

    now = time.monotonic()
    cached = _single_tick_cache.get(symbol)
    if cached and (now - cached[0]) < _SINGLE_TICK_CACHE_TTL:
        return dict(cached[1]), None

    if now < _upstox_cooldown_until:
        return None, "Upstox rate-limit cooldown active."

    lock = _single_tick_locks.setdefault(symbol, asyncio.Lock())
    async with lock:
        now = time.monotonic()
    cached = _single_tick_cache.get(symbol)
    if cached and (now - cached[0]) < _SINGLE_TICK_CACHE_TTL:
        return dict(cached[1]), None

    if now < _upstox_cooldown_until:
        return None, "Upstox rate-limit cooldown active."

    lock = _single_tick_locks.setdefault(symbol, asyncio.Lock())
    async with lock:
        now = time.monotonic()
        cached = _single_tick_cache.get(symbol)
        if cached and (now - cached[0]) < _SINGLE_TICK_CACHE_TTL:
            return dict(cached[1]), None

        url = f"https://api.upstox.com/v2/market-quote/quotes?instrument_key={quote(instrument_key, safe='')}"
        headers = {
            "Accept": "application/json",
            "Authorization": f"Bearer {settings.UPSTOX_ACCESS_TOKEN}",
        }
        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                res = await client.get(url, headers=headers)
                if res.status_code == 429:
                    _upstox_cooldown_until = time.monotonic() + _COOLDOWN_SECONDS
                    return None, _clean_upstox_error(res.status_code, res.text)
                if res.status_code != 200:
                    return None, _clean_upstox_error(res.status_code, res.text)

                payload = res.json().get("data", {})
                if not isinstance(payload, dict) or not payload:
                    return None, "Empty quote payload."

                item = next(iter(payload.values()))
                parsed = _parse_upstox_quote_item(symbol, item)
                _single_tick_cache[symbol] = (time.monotonic(), parsed)
                if _quote_cache_data:
                    _quote_cache_data[symbol] = parsed
                return parsed, None
        except Exception as e:
            return None, f"Tick fetch error: {str(e)[:60]}"


def _inject_live_ltp_into_df(df: pd.DataFrame, live_ltp: Optional[float], timeframe: str) -> pd.DataFrame:
    """Ensure the rightmost candle close/high/low matches live LTP 1:1."""
    if not live_ltp or live_ltp <= 0 or df.empty:
        return df

    df = df.copy()
    last_idx = df.index[-1]
    df.at[last_idx, "close"] = float(live_ltp)
    df.at[last_idx, "high"] = max(float(df.at[last_idx, "high"]), float(live_ltp))
    df.at[last_idx, "low"] = min(float(df.at[last_idx, "low"]), float(live_ltp))
    return df


async def _upstox_get_candles(client: httpx.AsyncClient, url: str, headers: dict) -> Tuple[List, Optional[str]]:
    global _last_candle_req_ts, _upstox_cooldown_until

    for attempt in range(3):
        async with _candle_pace_lock:
            elapsed = time.monotonic() - _last_candle_req_ts
            if elapsed < 0.22:
                await asyncio.sleep(0.22 - elapsed)
            _last_candle_req_ts = time.monotonic()

        res = await client.get(url, headers=headers)
        if res.status_code == 200:
            return res.json().get("data", {}).get("candles", []), None
        if res.status_code != 429:
            return [], _clean_upstox_error(res.status_code, res.text)
        await asyncio.sleep(0.7 * (2 ** attempt))

    _upstox_cooldown_until = time.monotonic() + _COOLDOWN_SECONDS
    return [], "Upstox API rate-limited (HTTP 429). Retrying shortly."


async def fetch_upstox_candles(
    symbol: str,
    timeframe: str = "5m",
    live_ltp: float = None,
) -> Tuple[List[Dict], str]:
    """
    Merge historical candles (/v2/historical-candle/...) with today's live intraday
    candles (/v2/historical-candle/intraday/...), resample cleanly to 5m/10m/15m/1h,
    and inject live LTP into the rightmost candle.
    """
    instrument_key = SYMBOL_MAP.get(symbol)
    if not instrument_key:
        return [], f"Missing ISIN for {symbol}"

    cached = get_cached_candles(symbol, timeframe)
    if cached is not None:
        if live_ltp and live_ltp > 0 and cached:
            updated = [dict(c) for c in cached]
            updated[-1]["close"] = float(live_ltp)
            updated[-1]["high"] = max(float(updated[-1]["high"]), float(live_ltp))
            updated[-1]["low"] = min(float(updated[-1]["low"]), float(live_ltp))
            return updated, ""
        return cached, ""

    if is_upstox_in_cooldown():
        return [], "Upstox rate-limit cooldown active."

    encoded_key = quote(instrument_key, safe="")
    now_ist = datetime.now(IST_TZ)
    to_date = now_ist.strftime("%Y-%m-%d")

    if timeframe in ["5m", "10m", "15m"]:
        interval_slug = "1minute"
        from_date = (now_ist - timedelta(days=5)).strftime("%Y-%m-%d")
        fetch_intraday = True
    elif timeframe in ["30m", "1h"]:
        interval_slug = "30minute"
        from_date = (now_ist - timedelta(days=20)).strftime("%Y-%m-%d")
        fetch_intraday = True
    elif timeframe == "1d":
        interval_slug = "day"
        from_date = (now_ist - timedelta(days=90)).strftime("%Y-%m-%d")
        fetch_intraday = False
    else:
        interval_slug = "1minute"
        from_date = (now_ist - timedelta(days=5)).strftime("%Y-%m-%d")
        fetch_intraday = True

    hist_url = f"https://api.upstox.com/v2/historical-candle/{encoded_key}/{interval_slug}/{to_date}/{from_date}"
    intra_url = f"https://api.upstox.com/v2/historical-candle/intraday/{encoded_key}/{interval_slug}"
    headers = {
        "Accept": "application/json",
        "Authorization": f"Bearer {settings.UPSTOX_ACCESS_TOKEN}",
    }

    async with _candle_semaphore:
        cached = get_cached_candles(symbol, timeframe)
        if cached is not None:
            return cached, ""

        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                hist_candles, hist_err = await _upstox_get_candles(client, hist_url, headers)
                intra_candles: List = []
                intra_err: Optional[str] = None

                if fetch_intraday and not is_upstox_in_cooldown():
                    intra_candles, intra_err = await _upstox_get_candles(client, intra_url, headers)

                combined = list(hist_candles) + list(intra_candles)
                if not combined:
                    return [], hist_err or intra_err or f"Upstox returned 0 candles for {symbol}"

                if timeframe == "1d" and live_ltp and live_ltp > 0:
                    today_str = now_ist.strftime("%Y-%m-%d")
                    if str(combined[0][0]).startswith(today_str):
                        combined[0][4] = live_ltp
                        combined[0][2] = max(float(combined[0][2]), float(live_ltp))
                        combined[0][3] = min(float(combined[0][3]), float(live_ltp))
                    else:
                        combined.insert(
                            0,
                            [now_ist.isoformat(), live_ltp, live_ltp, live_ltp, live_ltp, 0, 0],
                        )

                df = pd.DataFrame(combined, columns=["date", "open", "high", "low", "close", "volume", "oi"])
                df["date"] = pd.to_datetime(df["date"], utc=True).dt.tz_convert(IST_TZ)
                for col in ["open", "high", "low", "close", "volume"]:
                    df[col] = pd.to_numeric(df[col], errors="coerce")

                df = (
                    df.dropna(subset=["date", "open", "high", "low", "close"])
                    .drop_duplicates(subset=["date"], keep="last")
                    .sort_values("date")
                    .set_index("date")
                )

                if timeframe in RESAMPLE_SPECS:
                    df = resample_ohlcv(df, timeframe)

                df = _inject_live_ltp_into_df(df, live_ltp, timeframe)
                df = df.reset_index()

                formatted_candles = [
                    {
                        "date": int(row["date"].timestamp()),
                        "open": round(float(row["open"]), 2),
                        "high": round(float(row["high"]), 2),
                        "low": round(float(row["low"]), 2),
                        "close": round(float(row["close"]), 2),
                        "volume": int(row["volume"]),
                    }
                    for _, row in df.iterrows()
                ]

                _candle_cache[(symbol, timeframe)] = (time.monotonic(), formatted_candles)
                return formatted_candles, ""
        except Exception as e:
            return [], f"Upstox candle error for {symbol}: {str(e)[:80]}"