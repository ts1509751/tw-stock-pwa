import { useCallback, useEffect, useState } from 'react';
import { arrayMove } from '@dnd-kit/sortable';
import type { MarketType, StockInfo, WatchlistItem } from '../types/stock';

const WATCHLIST_STORAGE_KEY = 'twstock_watchlist_v1';

const DEFAULT_WATCHLIST: WatchlistItem[] = [
  { id: 'tse_2330', code: '2330', name: '台積電', market: 'tse' },
  { id: 'tse_2317', code: '2317', name: '鴻海', market: 'tse' },
  { id: 'tse_2454', code: '2454', name: '聯發科', market: 'tse' },
  { id: 'tse_0050', code: '0050', name: '元大台灣50', market: 'tse' },
  { id: 'otc_8069', code: '8069', name: '元太', market: 'otc' },
  { id: 'otc_6488', code: '6488', name: '環球晶', market: 'otc' },
];

function loadWatchlist(): WatchlistItem[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return DEFAULT_WATCHLIST;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_WATCHLIST;
    const valid = parsed.filter(
      (x): x is WatchlistItem =>
        x &&
        typeof x.code === 'string' &&
        typeof x.name === 'string' &&
        (x.market === 'tse' || x.market === 'otc')
    );
    return valid.map((x) => ({
      ...x,
      id: `${x.market}_${x.code}`,
    }));
  } catch {
    return DEFAULT_WATCHLIST;
  }
}

export function useWatchlist() {
  const [items, setItems] = useState<WatchlistItem[]>(loadWatchlist);

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  const hasStock = useCallback(
    (code: string, market: MarketType) =>
      items.some((x) => x.code === code && x.market === market),
    [items]
  );

  const addStock = useCallback((stock: StockInfo) => {
    const id = `${stock.market}_${stock.code}`;
    setItems((prev) => {
      if (prev.some((x) => x.id === id)) return prev;
      return [{ ...stock, id }, ...prev];
    });
  }, []);

  const removeStock = useCallback((id: string) => {
    setItems((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const toggleStock = useCallback((stock: StockInfo) => {
    const id = `${stock.market}_${stock.code}`;
    setItems((prev) => {
      if (prev.some((x) => x.id === id)) {
        return prev.filter((x) => x.id !== id);
      }
      return [{ ...stock, id }, ...prev];
    });
  }, []);

  const reorder = useCallback((activeId: string, overId: string) => {
    if (activeId === overId) return;
    setItems((prev) => {
      const oldIndex = prev.findIndex((x) => x.id === activeId);
      const newIndex = prev.findIndex((x) => x.id === overId);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  }, []);

  const updateStockName = useCallback((code: string, market: MarketType, name: string) => {
    const id = `${market}_${code}`;
    setItems((prev) =>
      prev.map((x) => (x.id === id && x.name !== name ? { ...x, name } : x))
    );
  }, []);

  return {
    items,
    hasStock,
    addStock,
    removeStock,
    toggleStock,
    reorder,
    updateStockName,
  };
}
