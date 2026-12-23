import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus, RefreshCw, TrendingUp } from 'lucide-react';
import { SearchModal } from './components/SearchModal';
import { StockDetail } from './components/StockDetail';
import { Watchlist } from './components/Watchlist';
import { useQuotes } from './hooks/useQuotes';
import { useStockCatalog } from './hooks/useStockCatalog';
import { useWatchlist } from './hooks/useWatchlist';
import type { StockInfo } from './types/stock';
import { formatTimestamp } from './utils/format';

export default function App() {
  const { items, hasStock, toggleStock, removeStock, reorder } = useWatchlist();
  const { stocks: catalog, loading: catalogLoading } = useStockCatalog();

  const [selectedStock, setSelectedStock] = useState<StockInfo | null>(
    () => items[0] || { code: '2330', name: '台積電', market: 'tse' }
  );
  // Controls mobile view transition between watchlist (false) and stock detail (true)
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // Sync URL hash for natural mobile browser Back button behavior
  useEffect(() => {
    const onHashChange = () => {
      if (!window.location.hash || window.location.hash === '#/') {
        setMobileShowDetail(false);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Track quotes for all watchlist items + currently inspected stock
  const trackedSymbols = useMemo(() => {
    const list: Array<{ code: string; market: StockInfo['market'] }> = items.map((i) => ({
      code: i.code,
      market: i.market,
    }));
    if (
      selectedStock &&
      !list.some(
        (x) => x.code === selectedStock.code && x.market === selectedStock.market
      )
    ) {
      list.push({ code: selectedStock.code, market: selectedStock.market });
    }
    return list;
  }, [items, selectedStock]);

  const {
    quotesMap,
    marketStatus,
    loading,
    stale,
    lastUpdated,
    errorMsg,
    countdown,
    refresh,
  } = useQuotes(trackedSymbols);

  const handleSelectStock = (stock: StockInfo) => {
    setSelectedStock(stock);
    setMobileShowDetail(true);
    const targetHash = `#/stock/${stock.market}/${stock.code}`;
    if (window.location.hash !== targetHash) {
      window.history.pushState(null, '', targetHash);
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleBackToWatchlist = () => {
    setMobileShowDetail(false);
    if (window.location.hash && window.location.hash !== '#/') {
      window.history.back();
    }
  };

  const selectedKey = selectedStock ? `${selectedStock.market}_${selectedStock.code}` : null;
  const selectedQuote = selectedKey ? quotesMap[selectedKey] : undefined;

  const statusDotClass =
    marketStatus?.isOpen
      ? 'live'
      : marketStatus?.phase === 'pre_market' || marketStatus?.phase === 'closing'
      ? 'pre'
      : '';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <TrendingUp size={17} color="#f23645" strokeWidth={2.3} />
            </div>
            <div>
              <h1 className="brand-title">台股即時看盤</h1>
              <div className="market-meta mono">
                <span className={`status-dot ${statusDotClass}`} />
                <span>{marketStatus?.label || '連線中'}</span>
                {marketStatus?.shouldPoll && <span>· {countdown}s 更新</span>}
                {lastUpdated && <span>· {formatTimestamp(lastUpdated)}</span>}
              </div>
            </div>
          </div>

          <div className="header-actions">
            <button
              type="button"
              id="header-refresh-btn"
              className="icon-btn"
              onClick={refresh}
              disabled={loading}
              aria-label="立即更新報價"
              title="立即更新報價"
            >
              <RefreshCw size={15} className={loading ? 'spin' : ''} />
            </button>
            <button
              type="button"
              id="header-add-btn"
              className="icon-btn primary"
              onClick={() => setSearchOpen(true)}
            >
              <Plus size={15} />
              <span>新增</span>
            </button>
          </div>
        </div>
      </header>

      {(stale || errorMsg) && (
        <div className="notice-banner" role="status">
          <AlertTriangle size={14} style={{ flexShrink: 0 }} />
          <span>
            {errorMsg || '證交所暫時限流或非盤中時段，已自動顯示最後一筆快取資料'}
          </span>
        </div>
      )}

      <main className={`workspace ${mobileShowDetail ? 'showing-detail' : ''}`}>
        <Watchlist
          items={items}
          quotesMap={quotesMap}
          selectedId={selectedKey}
          loading={loading}
          onSelect={handleSelectStock}
          onRemove={removeStock}
          onReorder={reorder}
          onOpenSearch={() => setSearchOpen(true)}
        />

        {selectedStock && (
          <StockDetail
            stock={selectedStock}
            quote={selectedQuote}
            inWatchlist={hasStock(selectedStock.code, selectedStock.market)}
            onToggleWatchlist={() => toggleStock(selectedStock)}
            onBack={handleBackToWatchlist}
          />
        )}
      </main>

      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        stocks={catalog}
        catalogLoading={catalogLoading}
        hasStock={hasStock}
        onToggleStock={toggleStock}
        onSelectStock={handleSelectStock}
      />
    </div>
  );
}
