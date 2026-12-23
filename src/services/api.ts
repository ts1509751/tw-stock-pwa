import type {
  Candle,
  HistoryApiResponse,
  MarketType,
  Quote,
  QuotesApiResponse,
  StockInfo,
  StocksApiResponse,
} from '../types/stock';

const CATALOG_CACHE_KEY = 'twstock_catalog_v1';
const QUOTES_CACHE_KEY = 'twstock_last_quotes_v1';
const HISTORY_CACHE_PREFIX = 'twstock_hist_v1_';

export function readCachedQuotes(): Record<string, Quote> {
  try {
    const raw = localStorage.getItem(QUOTES_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeCachedQuotes(quotes: Quote[]): void {
  if (!quotes.length) return;
  try {
    const existing = readCachedQuotes();
    for (const q of quotes) {
      if (q.price !== null) {
        existing[`${q.market}_${q.code}`] = q;
      }
    }
    localStorage.setItem(QUOTES_CACHE_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage quota errors
  }
}

export function readCachedCatalog(): { stocks: StockInfo[]; updatedAt: number } | null {
  try {
    const raw = localStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.stocks) && parsed.stocks.length > 0) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedCatalog(stocks: StockInfo[], updatedAt: number): void {
  if (!stocks.length) return;
  try {
    localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify({ stocks, updatedAt }));
  } catch {
    // Ignore storage quota errors
  }
}

export function readCachedHistory(code: string, market: MarketType): Candle[] | null {
  try {
    const raw = sessionStorage.getItem(`${HISTORY_CACHE_PREFIX}${market}_${code}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.candles) ? parsed.candles : null;
  } catch {
    return null;
  }
}

function writeCachedHistory(code: string, market: MarketType, candles: Candle[]): void {
  if (!candles.length) return;
  try {
    sessionStorage.setItem(
      `${HISTORY_CACHE_PREFIX}${market}_${code}`,
      JSON.stringify({ candles, updatedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchStockCatalog(): Promise<StocksApiResponse> {
  const resp = await fetch('/api/stocks');
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as StocksApiResponse;
  if (Array.isArray(data.stocks) && data.stocks.length > 0) {
    writeCachedCatalog(data.stocks, data.updatedAt || Date.now());
  }
  return data;
}

export async function fetchQuotes(
  items: Array<{ code: string; market: MarketType }>
): Promise<QuotesApiResponse> {
  const symbols = items.map((i) => `${i.market}_${i.code}`).join(',');
  const resp = await fetch(`/api/quotes?symbols=${encodeURIComponent(symbols)}`);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as QuotesApiResponse;
  if (Array.isArray(data.quotes) && data.quotes.length > 0) {
    writeCachedQuotes(data.quotes);
  }
  return data;
}

export async function fetchHistory(
  code: string,
  market: MarketType,
  months = 8
): Promise<HistoryApiResponse> {
  const resp = await fetch(
    `/api/history?code=${encodeURIComponent(code)}&market=${encodeURIComponent(
      market
    )}&months=${months}`
  );
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as HistoryApiResponse;
  if (Array.isArray(data.candles) && data.candles.length > 0) {
    writeCachedHistory(code, market, data.candles);
  }
  return data;
}
