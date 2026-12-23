import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type Time,
} from 'lightweight-charts';
import { RefreshCw } from 'lucide-react';
import { fetchHistory, readCachedHistory } from '../services/api';
import type { Candle, MarketType, Quote, Timeframe } from '../types/stock';
import { aggregateCandles, calcKD, calcMA, calcRSI } from '../utils/indicators';
import { formatPrice, formatVolume, getTrendClass } from '../utils/format';

interface TechnicalChartProps {
  code: string;
  market: MarketType;
  liveQuote?: Quote;
}

interface CrosshairSnapshot {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ma5: number | null;
  ma20: number | null;
  ma60: number | null;
  k: number | null;
  d: number | null;
  rsi6: number | null;
  rsi14: number | null;
}

const historyMemoryCache = new Map<string, { candles: Candle[]; months: number; stale: boolean; partial: boolean }>();

export function TechnicalChart({ code, market, liveQuote }: TechnicalChartProps) {
  const [timeframe, setTimeframe] = useState<Timeframe>('D');
  const [showMA5, setShowMA5] = useState(true);
  const [showMA20, setShowMA20] = useState(true);
  const [showMA60, setShowMA60] = useState(true);
  const [showKD, setShowKD] = useState(true);
  const [showRSI, setShowRSI] = useState(true);

  const [dailyCandles, setDailyCandles] = useState<Candle[]>(() => {
    const mem = historyMemoryCache.get(`${market}_${code}`);
    if (mem) return mem.candles;
    return readCachedHistory(code, market) || [];
  });
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [staleNotice, setStaleNotice] = useState(false);
  const [hoverData, setHoverData] = useState<CrosshairSnapshot | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  // Determine how many months of daily data we need for the selected timeframe
  const requiredMonths = timeframe === 'D' ? 9 : 24;

  // Fetch historical daily candles whenever stock or requiredMonths changes
  useEffect(() => {
    const key = `${market}_${code}`;
    const mem = historyMemoryCache.get(key);
    if (mem && mem.months >= requiredMonths && mem.candles.length > 0) {
      setDailyCandles(mem.candles);
      setStaleNotice(mem.stale || mem.partial);
      setErrorText(null);
      return;
    }

    // Show whatever cached history we have immediately while loading deeper history
    const localCached = mem?.candles || readCachedHistory(code, market) || [];
    if (localCached.length > 0) {
      setDailyCandles(localCached);
    } else {
      setDailyCandles([]);
    }

    let cancelled = false;
    setLoading(true);
    setErrorText(null);

    fetchHistory(code, market, requiredMonths)
      .then((res) => {
        if (cancelled) return;
        if (res.candles && res.candles.length > 0) {
          historyMemoryCache.set(key, {
            candles: res.candles,
            months: requiredMonths,
            stale: Boolean(res.stale),
            partial: Boolean(res.partial),
          });
          setDailyCandles(res.candles);
          setStaleNotice(Boolean(res.stale || res.partial));
          setErrorText(null);
        } else if (localCached.length === 0) {
          setErrorText('目前無法取得歷史 K 線資料，請稍後重試');
        }
      })
      .catch(() => {
        if (cancelled) return;
        if (localCached.length > 0) {
          setStaleNotice(true);
        } else {
          setErrorText('歷史資料連線逾時，請稍後再試');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [code, market, requiredMonths]);

  // Merge latest live intraday quote into daily candles
  const mergedDaily = useMemo(() => {
    if (!liveQuote || !liveQuote.date || liveQuote.price === null || liveQuote.price <= 0) {
      return dailyCandles;
    }
    const open = liveQuote.open ?? liveQuote.price;
    const high = liveQuote.high ?? liveQuote.price;
    const low = liveQuote.low ?? liveQuote.price;
    if (open <= 0 || high <= 0 || low <= 0) return dailyCandles;

    const liveBar: Candle = {
      time: liveQuote.date,
      open,
      high,
      low,
      close: liveQuote.price,
      volume: liveQuote.volume ?? 0,
    };

    if (dailyCandles.length === 0) return [liveBar];

    const last = dailyCandles[dailyCandles.length - 1];
    if (last.time === liveBar.time) {
      return [...dailyCandles.slice(0, -1), liveBar];
    }
    if (liveBar.time > last.time) {
      return [...dailyCandles, liveBar];
    }
    return dailyCandles;
  }, [dailyCandles, liveQuote]);

  // Aggregate to D / W / M and calculate all technical indicators
  const computed = useMemo(() => {
    const candles = aggregateCandles(mergedDaily, timeframe);
    const ma5 = calcMA(candles, 5);
    const ma20 = calcMA(candles, 20);
    const ma60 = calcMA(candles, 60);
    const kd = calcKD(candles, 9);
    const rsi6 = calcRSI(candles, 6);
    const rsi14 = calcRSI(candles, 14);

    const candleByTime = new Map(candles.map((c) => [c.time, c]));
    const ma5ByTime = new Map(ma5.map((p) => [p.time, p.value]));
    const ma20ByTime = new Map(ma20.map((p) => [p.time, p.value]));
    const ma60ByTime = new Map(ma60.map((p) => [p.time, p.value]));
    const kdByTime = new Map(kd.map((p) => [p.time, p]));
    const rsi6ByTime = new Map(rsi6.map((p) => [p.time, p.value]));
    const rsi14ByTime = new Map(rsi14.map((p) => [p.time, p.value]));

    const latestCandle = candles.length > 0 ? candles[candles.length - 1] : null;
    const latestSnapshot: CrosshairSnapshot | null = latestCandle
      ? {
          time: latestCandle.time,
          open: latestCandle.open,
          high: latestCandle.high,
          low: latestCandle.low,
          close: latestCandle.close,
          volume: latestCandle.volume,
          ma5: ma5ByTime.get(latestCandle.time) ?? null,
          ma20: ma20ByTime.get(latestCandle.time) ?? null,
          ma60: ma60ByTime.get(latestCandle.time) ?? null,
          k: kdByTime.get(latestCandle.time)?.k ?? null,
          d: kdByTime.get(latestCandle.time)?.d ?? null,
          rsi6: rsi6ByTime.get(latestCandle.time) ?? null,
          rsi14: rsi14ByTime.get(latestCandle.time) ?? null,
        }
      : null;

    return {
      candles,
      ma5,
      ma20,
      ma60,
      kd,
      rsi6,
      rsi14,
      candleByTime,
      ma5ByTime,
      ma20ByTime,
      ma60ByTime,
      kdByTime,
      rsi6ByTime,
      rsi14ByTime,
      latestSnapshot,
    };
  }, [mergedDaily, timeframe]);

  const chartHeight = useMemo(() => {
    let h = 340;
    if (showKD) h += 105;
    if (showRSI) h += 105;
    return h;
  }, [showKD, showRSI]);

  // Mount & render TradingView lightweight-charts v5 multi-pane chart
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (chartRef.current) {
      chartRef.current.remove();
      chartRef.current = null;
    }

    if (computed.candles.length === 0) {
      setHoverData(null);
      return;
    }

    const chart = createChart(container, {
      width: container.clientWidth || 340,
      height: chartHeight,
      layout: {
        background: { type: ColorType.Solid, color: '#0b0e14' },
        textColor: '#94a3b8',
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 11,
        panes: {
          separatorColor: 'rgba(255, 255, 255, 0.08)',
          separatorHoverColor: 'rgba(56, 189, 248, 0.25)',
          enableResize: false,
        },
      },
      grid: {
        vertLines: { color: 'rgba(255, 255, 255, 0.04)' },
        horzLines: { color: 'rgba(255, 255, 255, 0.045)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(148, 163, 184, 0.45)',
          labelBackgroundColor: '#1e293b',
        },
        horzLine: {
          color: 'rgba(148, 163, 184, 0.45)',
          labelBackgroundColor: '#1e293b',
        },
      },
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
        scaleMargins: { top: 0.08, bottom: 0.08 },
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
        timeVisible: false,
        rightOffset: 4,
        barSpacing: timeframe === 'D' ? 7 : timeframe === 'W' ? 9 : 14,
        minBarSpacing: 3,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    chartRef.current = chart;

    // Pane 0: K-Line Candlestick (Taiwan convention: Red Up / Green Down)
    const candleSeries = chart.addSeries(
      CandlestickSeries,
      {
        upColor: '#f23645',
        downColor: '#10b981',
        borderUpColor: '#f23645',
        borderDownColor: '#10b981',
        wickUpColor: '#f23645',
        wickDownColor: '#10b981',
      },
      0
    );
    candleSeries.setData(
      computed.candles.map((c) => ({
        time: c.time as Time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    if (showMA5 && computed.ma5.length > 0) {
      const s = chart.addSeries(
        LineSeries,
        {
          color: '#f59e0b',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        },
        0
      );
      s.setData(computed.ma5.map((p) => ({ time: p.time as Time, value: p.value })));
    }

    if (showMA20 && computed.ma20.length > 0) {
      const s = chart.addSeries(
        LineSeries,
        {
          color: '#38bdf8',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        },
        0
      );
      s.setData(computed.ma20.map((p) => ({ time: p.time as Time, value: p.value })));
    }

    if (showMA60 && computed.ma60.length > 0) {
      const s = chart.addSeries(
        LineSeries,
        {
          color: '#cbd5e1',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        },
        0
      );
      s.setData(computed.ma60.map((p) => ({ time: p.time as Time, value: p.value })));
    }

    // Pane 1: Volume Histogram
    const volSeries = chart.addSeries(
      HistogramSeries,
      {
        priceFormat: { type: 'volume' },
        priceLineVisible: false,
        lastValueVisible: false,
      },
      1
    );
    volSeries.setData(
      computed.candles.map((c) => ({
        time: c.time as Time,
        value: c.volume,
        color:
          c.close >= c.open
            ? 'rgba(242, 54, 69, 0.58)'
            : 'rgba(16, 185, 129, 0.58)',
      }))
    );

    let nextPane = 2;
    let kdPaneIdx: number | null = null;
    let rsiPaneIdx: number | null = null;

    // Optional Pane: KD (9, 3, 3)
    if (showKD && computed.kd.length > 0) {
      kdPaneIdx = nextPane++;
      const kSeries = chart.addSeries(
        LineSeries,
        {
          color: '#f59e0b',
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: true,
          autoscaleInfoProvider: () => ({
            priceRange: { minValue: 0, maxValue: 100 },
          }),
        },
        kdPaneIdx
      );
      kSeries.setData(computed.kd.map((p) => ({ time: p.time as Time, value: p.k })));
      kSeries.createPriceLine({
        price: 80,
        color: 'rgba(242, 54, 69, 0.35)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
      });
      kSeries.createPriceLine({
        price: 20,
        color: 'rgba(16, 185, 129, 0.35)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
      });

      const dSeries = chart.addSeries(
        LineSeries,
        {
          color: '#38bdf8',
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: true,
        },
        kdPaneIdx
      );
      dSeries.setData(computed.kd.map((p) => ({ time: p.time as Time, value: p.d })));
    }

    // Optional Pane: RSI (6, 14)
    if (showRSI && (computed.rsi6.length > 0 || computed.rsi14.length > 0)) {
      rsiPaneIdx = nextPane++;
      const rsi6Series = chart.addSeries(
        LineSeries,
        {
          color: '#f59e0b',
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: true,
          autoscaleInfoProvider: () => ({
            priceRange: { minValue: 0, maxValue: 100 },
          }),
        },
        rsiPaneIdx
      );
      if (computed.rsi6.length > 0) {
        rsi6Series.setData(
          computed.rsi6.map((p) => ({ time: p.time as Time, value: p.value }))
        );
      }
      rsi6Series.createPriceLine({
        price: 70,
        color: 'rgba(242, 54, 69, 0.35)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
      });
      rsi6Series.createPriceLine({
        price: 30,
        color: 'rgba(16, 185, 129, 0.35)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
      });

      if (computed.rsi14.length > 0) {
        const rsi14Series = chart.addSeries(
          LineSeries,
          {
            color: '#38bdf8',
            lineWidth: 2,
            priceLineVisible: false,
            lastValueVisible: true,
            crosshairMarkerVisible: true,
          },
          rsiPaneIdx
        );
        rsi14Series.setData(
          computed.rsi14.map((p) => ({ time: p.time as Time, value: p.value }))
        );
      }
    }

    // Set balanced pane stretch proportions
    const panes = chart.panes();
    if (panes[0]) panes[0].setStretchFactor(3.1);
    if (panes[1]) panes[1].setStretchFactor(0.95);
    if (kdPaneIdx !== null && panes[kdPaneIdx]) panes[kdPaneIdx].setStretchFactor(1.1);
    if (rsiPaneIdx !== null && panes[rsiPaneIdx]) panes[rsiPaneIdx].setStretchFactor(1.1);

    // Show recent ~65 bars on Daily so candles & MAs look crisp on mobile
    const totalBars = computed.candles.length;
    const visibleBars = timeframe === 'D' ? 68 : timeframe === 'W' ? 52 : 24;
    if (totalBars > visibleBars) {
      chart.timeScale().setVisibleLogicalRange({
        from: totalBars - visibleBars,
        to: totalBars + 2,
      });
    } else {
      chart.timeScale().fitContent();
    }

    // Crosshair hover legend updates
    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'string') {
        setHoverData(null);
        return;
      }
      const c = computed.candleByTime.get(param.time);
      if (!c) {
        setHoverData(null);
        return;
      }
      const kdVal = computed.kdByTime.get(param.time);
      setHoverData({
        time: c.time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
        ma5: computed.ma5ByTime.get(param.time) ?? null,
        ma20: computed.ma20ByTime.get(param.time) ?? null,
        ma60: computed.ma60ByTime.get(param.time) ?? null,
        k: kdVal?.k ?? null,
        d: kdVal?.d ?? null,
        rsi6: computed.rsi6ByTime.get(param.time) ?? null,
        rsi14: computed.rsi14ByTime.get(param.time) ?? null,
      });
    });

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && chartRef.current) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) {
          chartRef.current.applyOptions({ width: w });
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [computed, chartHeight, showMA5, showMA20, showMA60, showKD, showRSI, timeframe]);

  const activeLegend = hoverData || computed.latestSnapshot;
  const barTrend = activeLegend
    ? getTrendClass(activeLegend.close - activeLegend.open)
    : 'flat';

  return (
    <section className="chart-card" aria-label="技術分析 K 線圖">
      <div className="chart-controls">
        <div className="segmented" role="tablist" aria-label="K 線週期">
          {(['D', 'W', 'M'] as Timeframe[]).map((tf) => (
            <button
              key={tf}
              type="button"
              role="tab"
              aria-selected={timeframe === tf}
              id={`tf-${tf}`}
              className={`seg-btn ${timeframe === tf ? 'active' : ''}`}
              onClick={() => setTimeframe(tf)}
            >
              {tf === 'D' ? '日 K' : tf === 'W' ? '週 K' : '月 K'}
            </button>
          ))}
        </div>

        <div className="indicator-toggles">
          <button
            type="button"
            className={`ind-chip ${showMA5 ? 'active' : ''}`}
            onClick={() => setShowMA5((v) => !v)}
          >
            <span className="ind-dot" style={{ background: 'var(--ma5)' }} />
            MA5
          </button>
          <button
            type="button"
            className={`ind-chip ${showMA20 ? 'active' : ''}`}
            onClick={() => setShowMA20((v) => !v)}
          >
            <span className="ind-dot" style={{ background: 'var(--ma20)' }} />
            MA20
          </button>
          <button
            type="button"
            className={`ind-chip ${showMA60 ? 'active' : ''}`}
            onClick={() => setShowMA60((v) => !v)}
          >
            <span className="ind-dot" style={{ background: 'var(--ma60)' }} />
            MA60
          </button>
          <button
            type="button"
            id="toggle-kd"
            className={`ind-chip ${showKD ? 'active' : ''}`}
            onClick={() => setShowKD((v) => !v)}
          >
            KD
          </button>
          <button
            type="button"
            id="toggle-rsi"
            className={`ind-chip ${showRSI ? 'active' : ''}`}
            onClick={() => setShowRSI((v) => !v)}
          >
            RSI
          </button>
        </div>
      </div>

      {activeLegend && (
        <div className="chart-legend mono">
          <div className="legend-row">
            <span className="legend-item">{activeLegend.time}</span>
            <span className="legend-item">
              開 <strong className={`trend-${barTrend}`}>{formatPrice(activeLegend.open)}</strong>
            </span>
            <span className="legend-item">
              高 <strong className={`trend-${barTrend}`}>{formatPrice(activeLegend.high)}</strong>
            </span>
            <span className="legend-item">
              低 <strong className={`trend-${barTrend}`}>{formatPrice(activeLegend.low)}</strong>
            </span>
            <span className="legend-item">
              收 <strong className={`trend-${barTrend}`}>{formatPrice(activeLegend.close)}</strong>
            </span>
            <span className="legend-item">
              量 <strong>{formatVolume(activeLegend.volume)}</strong>
            </span>
          </div>
          <div className="legend-row">
            {showMA5 && (
              <span className="legend-item" style={{ color: 'var(--ma5)' }}>
                MA5 <strong>{formatPrice(activeLegend.ma5)}</strong>
              </span>
            )}
            {showMA20 && (
              <span className="legend-item" style={{ color: 'var(--ma20)' }}>
                MA20 <strong>{formatPrice(activeLegend.ma20)}</strong>
              </span>
            )}
            {showMA60 && (
              <span className="legend-item" style={{ color: 'var(--ma60)' }}>
                MA60 <strong>{formatPrice(activeLegend.ma60)}</strong>
              </span>
            )}
            {showKD && (
              <>
                <span className="legend-item" style={{ color: 'var(--kd-k)' }}>
                  K(9) <strong>{activeLegend.k !== null ? activeLegend.k.toFixed(1) : '--'}</strong>
                </span>
                <span className="legend-item" style={{ color: 'var(--kd-d)' }}>
                  D(9) <strong>{activeLegend.d !== null ? activeLegend.d.toFixed(1) : '--'}</strong>
                </span>
              </>
            )}
            {showRSI && (
              <>
                <span className="legend-item" style={{ color: 'var(--rsi-6)' }}>
                  RSI6 <strong>{activeLegend.rsi6 !== null ? activeLegend.rsi6.toFixed(1) : '--'}</strong>
                </span>
                <span className="legend-item" style={{ color: 'var(--rsi-14)' }}>
                  RSI14 <strong>{activeLegend.rsi14 !== null ? activeLegend.rsi14.toFixed(1) : '--'}</strong>
                </span>
              </>
            )}
          </div>
        </div>
      )}

      <div className="chart-stage" style={{ minHeight: chartHeight }}>
        <div ref={containerRef} style={{ width: '100%', height: chartHeight }} />
        {loading && (
          <div className="chart-loading-overlay">
            <RefreshCw size={20} className="spin" />
            <span>載入{timeframe === 'D' ? '日' : timeframe === 'W' ? '週' : '月'} K 線資料...</span>
          </div>
        )}
        {!loading && errorText && computed.candles.length === 0 && (
          <div className="chart-loading-overlay">
            <span>{errorText}</span>
          </div>
        )}
      </div>

      <div className="chart-pane-tags">
        <span>
          副圖順序：K線+均線 → 成交量(張){showKD ? ' → KD(9,3,3)' : ''}{showRSI ? ' → RSI(6/14)' : ''}
        </span>
        {staleNotice && <span style={{ color: '#fbbf24' }}>部分歷史資料使用快取</span>}
      </div>
    </section>
  );
}
