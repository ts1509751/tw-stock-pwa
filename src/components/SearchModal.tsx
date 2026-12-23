import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, Search, X } from 'lucide-react';
import type { MarketType, StockInfo } from '../types/stock';

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  stocks: StockInfo[];
  catalogLoading: boolean;
  hasStock: (code: string, market: MarketType) => boolean;
  onToggleStock: (stock: StockInfo) => void;
  onSelectStock: (stock: StockInfo) => void;
}

const POPULAR_CODES = [
  '2330',
  '2317',
  '2454',
  '2308',
  '2382',
  '0050',
  '0056',
  '00878',
  '00919',
  '2603',
  '2881',
  '8069',
  '6488',
  '5274',
  '3293',
  '8299',
];

export function SearchModal({
  open,
  onClose,
  stocks,
  catalogLoading,
  hasStock,
  onToggleStock,
  onSelectStock,
}: SearchModalProps) {
  const [query, setQuery] = useState('');
  const [marketFilter, setMarketFilter] = useState<'all' | MarketType>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setMarketFilter('all');
      const timer = setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(timer);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const base =
      marketFilter === 'all' ? stocks : stocks.filter((s) => s.market === marketFilter);
    const q = query.trim().toLowerCase();

    if (!q) {
      const byCode = new Map(base.map((s) => [s.code, s]));
      const popular = POPULAR_CODES.map((c) => byCode.get(c)).filter(
        (s): s is StockInfo => Boolean(s)
      );
      if (popular.length > 0) return popular;
      return base.slice(0, 30);
    }

    const exactCode: StockInfo[] = [];
    const prefixCode: StockInfo[] = [];
    const otherMatch: StockInfo[] = [];

    for (const s of base) {
      const c = s.code.toLowerCase();
      const n = s.name.toLowerCase();
      if (c === q) {
        exactCode.push(s);
      } else if (c.startsWith(q)) {
        prefixCode.push(s);
      } else if (c.includes(q) || n.includes(q)) {
        otherMatch.push(s);
      }
      if (exactCode.length + prefixCode.length + otherMatch.length >= 120) break;
    }

    return [...exactCode, ...prefixCode, ...otherMatch].slice(0, 50);
  }, [stocks, query, marketFilter]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="搜尋台灣股票"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="search-sheet">
        <div className="search-sheet-header">
          <div className="search-input-row">
            <div className="search-input-wrap">
              <Search size={17} color="#64748b" />
              <input
                ref={inputRef}
                id="stock-search-input"
                className="search-input"
                type="text"
                inputMode="search"
                autoComplete="off"
                placeholder="輸入代號或名稱（如 2330、台積電、8069）"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  aria-label="清除搜尋"
                  onClick={() => setQuery('')}
                  style={{ color: '#94a3b8', display: 'flex' }}
                >
                  <X size={16} />
                </button>
              )}
            </div>
            <button
              type="button"
              id="close-search-btn"
              className="icon-btn"
              onClick={onClose}
            >
              關閉
            </button>
          </div>

          <div className="filter-chips">
            <button
              type="button"
              className={`filter-chip ${marketFilter === 'all' ? 'active' : ''}`}
              onClick={() => setMarketFilter('all')}
            >
              全部 ({stocks.length})
            </button>
            <button
              type="button"
              className={`filter-chip ${marketFilter === 'tse' ? 'active' : ''}`}
              onClick={() => setMarketFilter('tse')}
            >
              上市 TWSE
            </button>
            <button
              type="button"
              className={`filter-chip ${marketFilter === 'otc' ? 'active' : ''}`}
              onClick={() => setMarketFilter('otc')}
            >
              上櫃 TPEx
            </button>
          </div>
        </div>

        <div className="search-results">
          {!query && (
            <div
              style={{
                padding: '8px 16px 4px',
                fontSize: '11px',
                color: '#64748b',
                fontWeight: 500,
              }}
            >
              熱門標的（支援全市場上市與上櫃搜尋）
            </div>
          )}

          {catalogLoading && stocks.length === 0 ? (
            <div className="empty-state">載入上市上櫃股票清單中...</div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              找不到「{query}」相關標的
              <p>請確認股票代號或切換「上市 / 上櫃」篩選</p>
            </div>
          ) : (
            filtered.map((stock) => {
              const added = hasStock(stock.code, stock.market);
              return (
                <div key={`${stock.market}_${stock.code}`} className="search-result-row">
                  <button
                    type="button"
                    className="search-result-info"
                    onClick={() => {
                      onSelectStock(stock);
                      onClose();
                    }}
                  >
                    <span className="search-code mono">{stock.code}</span>
                    <span className="search-name">{stock.name}</span>
                    <span className={`market-badge ${stock.market}`}>
                      {stock.market === 'otc' ? '上櫃' : '上市'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`watch-toggle-btn ${added ? 'added' : ''}`}
                    onClick={() => onToggleStock(stock)}
                  >
                    {added ? (
                      <>
                        <Check size={14} /> 已加入
                      </>
                    ) : (
                      <>
                        <Plus size={14} /> 自選
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
