// Shared helpers, caches, and upstream fetchers for TWSE & TPEx public APIs.

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
};

// Built-in fallback catalog if both TWSE and TPEx OpenAPIs are unreachable on a cold start.
export const FALLBACK_STOCKS = [
  { code: '2330', name: '台積電', market: 'tse' },
  { code: '2317', name: '鴻海', market: 'tse' },
  { code: '2454', name: '聯發科', market: 'tse' },
  { code: '2308', name: '台達電', market: 'tse' },
  { code: '2382', name: '廣達', market: 'tse' },
  { code: '2881', name: '富邦金', market: 'tse' },
  { code: '2882', name: '國泰金', market: 'tse' },
  { code: '2891', name: '中信金', market: 'tse' },
  { code: '2412', name: '中華電', market: 'tse' },
  { code: '2303', name: '聯電', market: 'tse' },
  { code: '3711', name: '日月光投控', market: 'tse' },
  { code: '2603', name: '長榮', market: 'tse' },
  { code: '2609', name: '陽明', market: 'tse' },
  { code: '2615', name: '萬海', market: 'tse' },
  { code: '2002', name: '中鋼', market: 'tse' },
  { code: '1216', name: '統一', market: 'tse' },
  { code: '2884', name: '玉山金', market: 'tse' },
  { code: '2886', name: '兆豐金', market: 'tse' },
  { code: '3231', name: '緯創', market: 'tse' },
  { code: '6669', name: '緯穎', market: 'tse' },
  { code: '2345', name: '智邦', market: 'tse' },
  { code: '2357', name: '華碩', market: 'tse' },
  { code: '3008', name: '大立光', market: 'tse' },
  { code: '3034', name: '聯詠', market: 'tse' },
  { code: '2379', name: '瑞昱', market: 'tse' },
  { code: '0050', name: '元大台灣50', market: 'tse' },
  { code: '0056', name: '元大高股息', market: 'tse' },
  { code: '00878', name: '國泰永續高股息', market: 'tse' },
  { code: '00919', name: '群益台灣精選高息', market: 'tse' },
  { code: '00929', name: '復華台灣科技優息', market: 'tse' },
  { code: '006208', name: '富邦台50', market: 'tse' },
  { code: '8069', name: '元太', market: 'otc' },
  { code: '6488', name: '環球晶', market: 'otc' },
  { code: '5274', name: '信驊', market: 'otc' },
  { code: '3529', name: '力旺', market: 'otc' },
  { code: '6510', name: '精測', market: 'otc' },
  { code: '3293', name: '鈊象', market: 'otc' },
  { code: '8299', name: '群聯', market: 'otc' },
  { code: '5347', name: '世界', market: 'otc' },
  { code: '3105', name: '穩懋', market: 'otc' },
  { code: '5483', name: '中美晶', market: 'otc' },
  { code: '6147', name: '頎邦', market: 'otc' },
  { code: '3324', name: '雙鴻', market: 'otc' },
  { code: '4966', name: '譜瑞-KY', market: 'otc' },
  { code: '6121', name: '新普', market: 'otc' },
  { code: '00679B', name: '元大美債20年', market: 'otc' },
  { code: '00687B', name: '國泰20年美債', market: 'otc' },
];

export class StaleTtlCache {
  constructor(maxEntries = 500) {
    this.map = new Map();
    this.maxEntries = maxEntries;
  }

  getFresh(key) {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (Date.now() <= entry.expiresAt) {
      return entry;
    }
    return null;
  }

  getStale(key) {
    return this.map.get(key) || null;
  }

  set(key, value, ttlMs) {
    if (this.map.size >= this.maxEntries && !this.map.has(key)) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) this.map.delete(oldestKey);
    }
    const now = Date.now();
    this.map.set(key, {
      value,
      updatedAt: now,
      expiresAt: now + ttlMs,
    });
  }
}

// Shared module-level caches (survive across warm Vercel serverless invocations)
export const stocksCache = new StaleTtlCache(10);
export const quotesCache = new StaleTtlCache(100);
export const lastGoodQuotes = new Map(); // key: `${market}_${code}` -> Quote
export const historyMonthCache = new StaleTtlCache(600);
export const dailySnapshotMap = new Map(); // key: `${market}_${code}` -> daily close snapshot

export function parseNum(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const cleaned = String(raw).trim().replace(/,/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '--' || cleaned === '---' || cleaned.startsWith('X')) {
    return null;
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function roundPrice(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

export function getTickSize(price) {
  if (price < 10) return 0.01;
  if (price < 50) return 0.05;
  if (price < 100) return 0.1;
  if (price < 500) return 0.5;
  if (price < 1000) return 1;
  return 5;
}

export function calcLimitPrices(prevClose) {
  if (!prevClose || prevClose <= 0) {
    return { limitUp: null, limitDown: null };
  }
  const rawUp = prevClose * 1.1;
  const upTick = getTickSize(rawUp);
  // Floor to valid tick <= prevClose * 1.10 (account for floating point epsilon)
  const limitUp = roundPrice(Math.floor((rawUp + 1e-9) / upTick) * upTick);

  const rawDown = prevClose * 0.9;
  const downTick = getTickSize(rawDown);
  // Ceil to valid tick >= prevClose * 0.90
  const limitDown = roundPrice(Math.ceil((rawDown - 1e-9) / downTick) * downTick);

  return { limitUp, limitDown };
}

export function getTaipeiParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((p) => [p.type, p.value])
  );
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const hour = Number(parts.hour === '24' ? '0' : parts.hour);
  const minute = Number(parts.minute);
  const second = Number(parts.second);
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const weekday = weekdayMap[parts.weekday] ?? 0;

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday,
    isoDate: `${parts.year}-${parts.month}-${parts.day}`,
    isoTime: `${String(hour).padStart(2, '0')}:${parts.minute}:${parts.second}`,
    ymKey: `${parts.year}${parts.month}`,
  };
}

export function getMarketStatus(date = new Date()) {
  const tp = getTaipeiParts(date);
  const minutesOfDay = tp.hour * 60 + tp.minute;
  const isWeekday = tp.weekday >= 1 && tp.weekday <= 5;

  let phase = 'closed';
  let label = '已收盤';
  let isOpen = false;
  let shouldPoll = false;

  if (!isWeekday) {
    phase = 'weekend';
    label = '週末休市';
  } else if (minutesOfDay >= 510 && minutesOfDay < 540) {
    // 08:30 - 08:59
    phase = 'pre_market';
    label = '盤前試撮';
    shouldPoll = minutesOfDay >= 535;
  } else if (minutesOfDay >= 540 && minutesOfDay <= 810) {
    // 09:00 - 13:30
    phase = 'open';
    label = '盤中交易';
    isOpen = true;
    shouldPoll = true;
  } else if (minutesOfDay > 810 && minutesOfDay <= 815) {
    // 13:31 - 13:35 final closing catch-up
    phase = 'closing';
    label = '收盤撮合';
    shouldPoll = true;
  } else {
    phase = 'closed';
    label = '已收盤';
  }

  return {
    phase,
    label,
    isOpen,
    shouldPoll,
    taipeiDate: tp.isoDate,
    taipeiTime: tp.isoTime,
  };
}

export function rocDateToIso(rocStr) {
  if (!rocStr) return null;
  const s = String(rocStr).trim();
  // Format "115/12/01"
  if (s.includes('/')) {
    const parts = s.split('/');
    if (parts.length !== 3) return null;
    const rocYear = Number(parts[0]);
    const mm = parts[1].padStart(2, '0');
    const dd = parts[2].padStart(2, '0');
    if (!Number.isFinite(rocYear) || rocYear < 50) return null;
    return `${rocYear + 1911}-${mm}-${dd}`;
  }
  // Format "1151222" (7 digits ROC)
  if (/^\d{7}$/.test(s)) {
    const rocYear = Number(s.slice(0, 3));
    return `${rocYear + 1911}-${s.slice(3, 5)}-${s.slice(5, 7)}`;
  }
  // Format "20261223" (8 digits Gregorian)
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return null;
}

export async function fetchJson(url, { timeoutMs = 7000, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      headers: { ...BROWSER_HEADERS, ...headers },
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} for ${url}`);
    }
    const text = await resp.text();
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

export async function loadStockCatalog() {
  const fresh = stocksCache.getFresh('catalog');
  if (fresh) {
    return { stocks: fresh.value, stale: false, updatedAt: fresh.updatedAt };
  }

  const [twseResult, tpexResult] = await Promise.allSettled([
    fetchJson('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL', {
      timeoutMs: 9000,
    }),
    fetchJson('https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes', {
      timeoutMs: 9000,
    }),
  ]);

  const list = [];
  const seen = new Set();

  if (twseResult.status === 'fulfilled' && Array.isArray(twseResult.value)) {
    for (const row of twseResult.value) {
      const code = String(row.Code || '').trim();
      const name = String(row.Name || '').trim();
      if (!code || !name || seen.has(`tse_${code}`)) continue;
      seen.add(`tse_${code}`);

      const close = parseNum(row.ClosingPrice);
      const open = parseNum(row.OpeningPrice);
      const high = parseNum(row.HighestPrice);
      const low = parseNum(row.LowestPrice);
      const change = parseNum(row.Change);
      const shares = parseNum(row.TradeVolume);
      const volume = shares !== null ? Math.round(shares / 1000) : null;
      const date = rocDateToIso(row.Date);

      list.push({ code, name, market: 'tse' });

      if (close !== null) {
        const prevClose = change !== null ? roundPrice(close - change) : close;
        const { limitUp, limitDown } = calcLimitPrices(prevClose);
        dailySnapshotMap.set(`tse_${code}`, {
          code,
          name,
          market: 'tse',
          price: close,
          open,
          high,
          low,
          prevClose,
          change: change ?? 0,
          changePct: prevClose ? roundPrice(((change ?? 0) / prevClose) * 100) : 0,
          volume: volume ?? 0,
          limitUp,
          limitDown,
          date,
          time: '13:30:00',
        });
      }
    }
  }

  if (tpexResult.status === 'fulfilled' && Array.isArray(tpexResult.value)) {
    for (const row of tpexResult.value) {
      const code = String(row.SecuritiesCompanyCode || '').trim();
      const name = String(row.CompanyName || '').trim();
      if (!code || !name || seen.has(`otc_${code}`)) continue;
      // Exclude TPEx warrants (e.g. 7xxxxx, 6-digit non-ETF codes) so search stays focused on stocks & ETFs
      if (/^7\d{4}[A-Z0-9]?$/.test(code)) continue;
      if (/^\d{6}$/.test(code) && !code.startsWith('00')) continue;
      seen.add(`otc_${code}`);

      const close = parseNum(row.Close);
      const open = parseNum(row.Open);
      const high = parseNum(row.High);
      const low = parseNum(row.Low);
      const change = parseNum(row.Change);
      const shares = parseNum(row.TradingShares);
      const volume = shares !== null ? Math.round(shares / 1000) : null;
      const date = rocDateToIso(row.Date);

      list.push({ code, name, market: 'otc' });

      if (close !== null) {
        const prevClose = change !== null ? roundPrice(close - change) : close;
        const { limitUp, limitDown } = calcLimitPrices(prevClose);
        dailySnapshotMap.set(`otc_${code}`, {
          code,
          name,
          market: 'otc',
          price: close,
          open,
          high,
          low,
          prevClose,
          change: change ?? 0,
          changePct: prevClose ? roundPrice(((change ?? 0) / prevClose) * 100) : 0,
          volume: volume ?? 0,
          limitUp,
          limitDown,
          date,
          time: '13:30:00',
        });
      }
    }
  }

  if (list.length > 0) {
    // Ensure any fallback stock missing from partial upstream failure is still present
    if (twseResult.status !== 'fulfilled' || tpexResult.status !== 'fulfilled') {
      for (const fb of FALLBACK_STOCKS) {
        const key = `${fb.market}_${fb.code}`;
        if (!seen.has(key)) {
          seen.add(key);
          list.push(fb);
        }
      }
    }
    const partial = twseResult.status !== 'fulfilled' || tpexResult.status !== 'fulfilled';
    stocksCache.set('catalog', list, partial ? 5 * 60 * 1000 : 60 * 60 * 1000);
    return { stocks: list, stale: partial, updatedAt: Date.now() };
  }

  const stale = stocksCache.getStale('catalog');
  if (stale) {
    return { stocks: stale.value, stale: true, updatedAt: stale.updatedAt };
  }

  return { stocks: FALLBACK_STOCKS, stale: true, updatedAt: Date.now() };
}

export function setCorsAndCacheHeaders(res, cacheControl) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (cacheControl) {
    res.setHeader('Cache-Control', cacheControl);
  }
}
