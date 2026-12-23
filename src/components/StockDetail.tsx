import { ArrowLeft, Star } from 'lucide-react';
import type { Quote, StockInfo } from '../types/stock';
import {
  formatPrice,
  formatSignedChange,
  formatSignedPct,
  formatVolume,
  getTrendClass,
} from '../utils/format';
import { TechnicalChart } from './TechnicalChart';

interface StockDetailProps {
  stock: StockInfo;
  quote?: Quote;
  inWatchlist: boolean;
  onToggleWatchlist: () => void;
  onBack: () => void;
}

export function StockDetail({
  stock,
  quote,
  inWatchlist,
  onToggleWatchlist,
  onBack,
}: StockDetailProps) {
  const trend = getTrendClass(quote?.change);
  const pillClass = quote?.isLimitUp
    ? 'pill-limit-up'
    : quote?.isLimitDown
    ? 'pill-limit-down'
    : `pill-${trend}`;

  // Calculate visual day range marker position
  const low = quote?.low ?? null;
  const high = quote?.high ?? null;
  const price = quote?.price ?? null;
  const prevClose = quote?.prevClose ?? null;
  const hasRange = low !== null && high !== null && high > low && price !== null;

  const pricePct = hasRange
    ? Math.max(0, Math.min(100, ((price - low) / (high - low)) * 100))
    : 50;
  const prevPct =
    hasRange && prevClose !== null && prevClose >= low && prevClose <= high
      ? ((prevClose - low) / (high - low)) * 100
      : null;

  const priceCompareClass = (val: number | null | undefined) => {
    if (val === null || val === undefined || prevClose === null) return '';
    return `trend-${getTrendClass(val - prevClose)}`;
  };

  return (
    <section className="detail-pane" aria-label={`${stock.name} 個股資訊與技術線圖`}>
      <div className="detail-container">
        <div className="detail-topbar">
          <button
            type="button"
            id="back-to-watchlist"
            className="back-btn mobile-only"
            onClick={onBack}
          >
            <ArrowLeft size={16} />
            <span>自選股</span>
          </button>

          <div style={{ flex: 1 }} />

          <button
            type="button"
            id="detail-watchlist-toggle"
            className={`icon-btn ${inWatchlist ? 'active' : ''}`}
            onClick={onToggleWatchlist}
          >
            <Star
              size={15}
              fill={inWatchlist ? 'currentColor' : 'none'}
            />
            <span>{inWatchlist ? '已加入自選' : '加入自選'}</span>
          </button>
        </div>

        <div className="detail-hero">
          <div className="hero-top">
            <div className="hero-title-group">
              <div className="hero-title-row">
                <h2 className="hero-name">{quote?.name || stock.name}</h2>
                <span className="hero-code mono">{stock.code}</span>
                <span className={`market-badge ${stock.market}`}>
                  {stock.market === 'otc' ? '上櫃 TPEx' : '上市 TWSE'}
                </span>
              </div>
              <div className="hero-time mono">
                {quote?.date
                  ? `資料時間 ${quote.date} ${quote.time || ''}${
                      quote.stale ? ' (快取)' : ''
                    }`
                  : '載入即時報價中...'}
              </div>
            </div>
          </div>

          <div className="hero-price-row">
            <span className={`hero-price mono trend-${trend}`}>
              {formatPrice(quote?.price)}
            </span>
            <div className="hero-change-group mono">
              <span className={`trend-${trend}`}>
                {formatSignedChange(quote?.change)}
              </span>
              <span className={`change-pill ${pillClass}`}>
                {formatSignedPct(quote?.changePct)}
              </span>
              {quote?.isLimitUp && (
                <span className="limit-tag pill-limit-up">漲停</span>
              )}
              {quote?.isLimitDown && (
                <span className="limit-tag pill-limit-down">跌停</span>
              )}
            </div>
          </div>

          {hasRange && (
            <div className="range-section">
              <div className="range-labels mono">
                <span>當日低 {formatPrice(low)}</span>
                <span>當日高 {formatPrice(high)}</span>
              </div>
              <div className="range-track">
                <div
                  className="range-fill"
                  style={{
                    left: 0,
                    width: `${pricePct}%`,
                    background:
                      trend === 'up'
                        ? 'rgba(242, 54, 69, 0.45)'
                        : trend === 'down'
                        ? 'rgba(16, 185, 129, 0.45)'
                        : 'rgba(148, 163, 184, 0.4)',
                  }}
                />
                {prevPct !== null && (
                  <div
                    className="range-prev-tick"
                    style={{ left: `${prevPct}%` }}
                    title={`昨收 ${formatPrice(prevClose)}`}
                  />
                )}
                <div
                  className="range-marker"
                  style={{
                    left: `${pricePct}%`,
                    background:
                      trend === 'up'
                        ? 'var(--up)'
                        : trend === 'down'
                        ? 'var(--down)'
                        : 'var(--flat)',
                  }}
                />
              </div>
            </div>
          )}

          <div className="metrics-grid">
            <div className="metric-cell">
              <span className="metric-label">開盤</span>
              <span className={`metric-value mono ${priceCompareClass(quote?.open)}`}>
                {formatPrice(quote?.open)}
              </span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">最高</span>
              <span className={`metric-value mono ${priceCompareClass(quote?.high)}`}>
                {formatPrice(quote?.high)}
              </span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">最低</span>
              <span className={`metric-value mono ${priceCompareClass(quote?.low)}`}>
                {formatPrice(quote?.low)}
              </span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">收盤 / 現價</span>
              <span className={`metric-value mono trend-${trend}`}>
                {formatPrice(quote?.price)}
              </span>
            </div>

            <div className="metric-cell">
              <span className="metric-label">成交量（張）</span>
              <span className="metric-value mono">{formatVolume(quote?.volume)}</span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">昨收</span>
              <span className="metric-value mono">{formatPrice(quote?.prevClose)}</span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">漲停價</span>
              <span className="metric-value mono trend-up">
                {formatPrice(quote?.limitUp)}
              </span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">跌停價</span>
              <span className="metric-value mono trend-down">
                {formatPrice(quote?.limitDown)}
              </span>
            </div>
          </div>
        </div>

        <TechnicalChart code={stock.code} market={stock.market} liveQuote={quote} />
      </div>
    </section>
  );
}
