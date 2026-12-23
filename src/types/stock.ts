export type MarketType = 'tse' | 'otc';

export interface StockInfo {
  code: string;
  name: string;
  market: MarketType;
}

export interface WatchlistItem extends StockInfo {
  id: string; // `${market}_${code}`
}

export interface MarketStatus {
  phase: 'open' | 'pre_market' | 'closing' | 'closed' | 'weekend';
  label: string;
  isOpen: boolean;
  shouldPoll: boolean;
  taipeiDate: string;
  taipeiTime: string;
}

export interface Quote {
  code: string;
  name: string;
  market: MarketType;
  price: number | null;
  prevClose: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number; // lots (張)
  change: number;
  changePct: number;
  limitUp: number | null;
  limitDown: number | null;
  isLimitUp: boolean;
  isLimitDown: boolean;
  date: string | null;
  time: string | null;
  priceSource?: string;
  stale?: boolean;
}

export interface Candle {
  time: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number; // lots (張)
}

export type Timeframe = 'D' | 'W' | 'M';

export interface LinePoint {
  time: string;
  value: number;
}

export interface KdPoint {
  time: string;
  k: number;
  d: number;
}

export interface QuotesApiResponse {
  marketStatus: MarketStatus;
  stale: boolean;
  source: string;
  updatedAt: number;
  quotes: Quote[];
  error?: string;
}

export interface StocksApiResponse {
  count: number;
  stale: boolean;
  updatedAt: number;
  stocks: StockInfo[];
  error?: string;
}

export interface HistoryApiResponse {
  code: string;
  market: MarketType;
  months: number;
  stale: boolean;
  partial?: boolean;
  count: number;
  updatedAt: number;
  candles: Candle[];
  error?: string;
}
