import { describe, expect, it } from 'vitest';
import { aggregateCandles, calcKD, calcMA, calcRSI } from './indicators';
import type { Candle } from '../types/stock';

function makeDailyCandles(count: number): Candle[] {
  const result: Candle[] = [];
  const start = new Date(Date.UTC(2026, 0, 5)); // Monday 2026-01-05
  let price = 100;
  let dayOffset = 0;

  while (result.length < count) {
    const dt = new Date(start.getTime() + dayOffset * 86400000);
    dayOffset += 1;
    const dow = dt.getUTCDay();
    if (dow === 0 || dow === 6) continue;

    const delta = (result.length % 5 === 0 ? -2 : 1.5);
    const open = price;
    const close = Math.round((price + delta) * 100) / 100;
    const high = Math.max(open, close) + 1;
    const low = Math.min(open, close) - 1;
    price = close;

    result.push({
      time: dt.toISOString().slice(0, 10),
      open,
      high,
      low,
      close,
      volume: 1000 + result.length * 10,
    });
  }
  return result;
}

describe('technical indicators', () => {
  it('computes MA5, MA20, MA60 accurately', () => {
    const candles = makeDailyCandles(70);
    const ma5 = calcMA(candles, 5);
    const ma20 = calcMA(candles, 20);
    const ma60 = calcMA(candles, 60);

    expect(ma5.length).toBe(66);
    expect(ma20.length).toBe(51);
    expect(ma60.length).toBe(11);

    const expectedFirstMa5 =
      candles.slice(0, 5).reduce((acc, c) => acc + c.close, 0) / 5;
    expect(ma5[0].value).toBeCloseTo(expectedFirstMa5, 2);
  });

  it('computes KD (9,3,3) within [0, 100]', () => {
    const candles = makeDailyCandles(30);
    const kd = calcKD(candles, 9);
    expect(kd.length).toBe(22);
    for (const pt of kd) {
      expect(pt.k).toBeGreaterThanOrEqual(0);
      expect(pt.k).toBeLessThanOrEqual(100);
      expect(pt.d).toBeGreaterThanOrEqual(0);
      expect(pt.d).toBeLessThanOrEqual(100);
    }
  });

  it('computes Wilder RSI within [0, 100]', () => {
    const candles = makeDailyCandles(30);
    const rsi6 = calcRSI(candles, 6);
    const rsi14 = calcRSI(candles, 14);
    expect(rsi6.length).toBe(24);
    expect(rsi14.length).toBe(16);
    for (const pt of [...rsi6, ...rsi14]) {
      expect(pt.value).toBeGreaterThanOrEqual(0);
      expect(pt.value).toBeLessThanOrEqual(100);
    }
  });

  it('aggregates daily candles into weekly and monthly candles properly', () => {
    const candles = makeDailyCandles(45); // ~9 weeks, ~2+ months
    const weekly = aggregateCandles(candles, 'W');
    const monthly = aggregateCandles(candles, 'M');

    expect(weekly.length).toBe(9);
    expect(monthly.length).toBeGreaterThanOrEqual(2);

    // First week has 5 trading days (Mon-Fri 2026-01-05 .. 2026-01-09)
    const firstWeek = weekly[0];
    expect(firstWeek.open).toBe(candles[0].open);
    expect(firstWeek.close).toBe(candles[4].close);
    expect(firstWeek.high).toBe(Math.max(...candles.slice(0, 5).map((c) => c.high)));
    expect(firstWeek.low).toBe(Math.min(...candles.slice(0, 5).map((c) => c.low)));
    expect(firstWeek.volume).toBe(candles.slice(0, 5).reduce((s, c) => s + c.volume, 0));
  });
});
