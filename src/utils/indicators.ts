import type { Candle, KdPoint, LinePoint, Timeframe } from '../types/stock';

/**
 * Returns the Monday date key (YYYY-MM-DD) for an ISO date string, used to bucket daily candles into weekly bars.
 */
function getWeekBucketKey(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon ... 6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diffToMonday);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Aggregates daily OHLCV candles into Daily ('D'), Weekly ('W'), or Monthly ('M') candles.
 * Each aggregated bar keeps the last trading date in that bucket as its `time` so Lightweight Charts renders cleanly.
 */
export function aggregateCandles(daily: Candle[], timeframe: Timeframe): Candle[] {
  if (timeframe === 'D' || daily.length === 0) {
    return daily;
  }

  const buckets = new Map<string, Candle>();

  for (const bar of daily) {
    const bucketKey =
      timeframe === 'W' ? getWeekBucketKey(bar.time) : bar.time.slice(0, 7); // YYYY-MM

    const existing = buckets.get(bucketKey);
    if (!existing) {
      buckets.set(bucketKey, { ...bar });
    } else {
      existing.high = Math.max(existing.high, bar.high);
      existing.low = Math.min(existing.low, bar.low);
      existing.close = bar.close;
      existing.volume += bar.volume;
      existing.time = bar.time; // use latest trading date in that week/month
    }
  }

  return Array.from(buckets.values()).sort((a, b) => a.time.localeCompare(b.time));
}

/**
 * Simple Moving Average (MA5, MA20, MA60).
 */
export function calcMA(candles: Candle[], period: number): LinePoint[] {
  if (period <= 0 || candles.length < period) return [];
  const result: LinePoint[] = [];
  let sum = 0;

  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].close;
    if (i >= period) {
      sum -= candles[i - period].close;
    }
    if (i >= period - 1) {
      result.push({
        time: candles[i].time,
        value: Math.round((sum / period) * 100) / 100,
      });
    }
  }
  return result;
}

/**
 * Stochastic KD (default 9, 3, 3) following standard Taiwan market convention:
 * RSV = (Close - LowestLow_N) / (HighestHigh_N - LowestLow_N) * 100
 * K_t = (2/3) * K_{t-1} + (1/3) * RSV_t  (initial K_0 = 50)
 * D_t = (2/3) * D_{t-1} + (1/3) * K_t    (initial D_0 = 50)
 */
export function calcKD(candles: Candle[], period = 9): KdPoint[] {
  if (candles.length < period) return [];
  const result: KdPoint[] = [];
  let prevK = 50;
  let prevD = 50;

  for (let i = period - 1; i < candles.length; i++) {
    let highestHigh = -Infinity;
    let lowestLow = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      if (candles[j].high > highestHigh) highestHigh = candles[j].high;
      if (candles[j].low < lowestLow) lowestLow = candles[j].low;
    }
    const range = highestHigh - lowestLow;
    const rsv = range > 0 ? ((candles[i].close - lowestLow) / range) * 100 : 50;
    const k = (2 / 3) * prevK + (1 / 3) * rsv;
    const d = (2 / 3) * prevD + (1 / 3) * k;

    prevK = k;
    prevD = d;

    result.push({
      time: candles[i].time,
      k: Math.round(k * 100) / 100,
      d: Math.round(d * 100) / 100,
    });
  }

  return result;
}

/**
 * Wilder's Relative Strength Index (RSI6, RSI14).
 */
export function calcRSI(candles: Candle[], period = 14): LinePoint[] {
  if (candles.length <= period) return [];
  const result: LinePoint[] = [];

  let gainSum = 0;
  let lossSum = 0;

  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff > 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  const toRsi = (g: number, l: number) => {
    if (l === 0) return g === 0 ? 50 : 100;
    const rs = g / l;
    return 100 - 100 / (1 + rs);
  };

  result.push({
    time: candles[period].time,
    value: Math.round(toRsi(avgGain, avgLoss) * 100) / 100,
  });

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    result.push({
      time: candles[i].time,
      value: Math.round(toRsi(avgGain, avgLoss) * 100) / 100,
    });
  }

  return result;
}
