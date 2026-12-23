import { useEffect, useState } from 'react';
import { fetchStockCatalog, readCachedCatalog } from '../services/api';
import type { StockInfo } from '../types/stock';

export function useStockCatalog() {
  const [stocks, setStocks] = useState<StockInfo[]>(() => readCachedCatalog()?.stocks || []);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const cached = readCachedCatalog();
    const isFresh = cached && Date.now() - cached.updatedAt < 6 * 60 * 60 * 1000;
    if (isFresh && cached.stocks.length > 100) {
      return;
    }

    let cancelled = false;
    setLoading(true);
    fetchStockCatalog()
      .then((res) => {
        if (!cancelled && res.stocks.length > 0) {
          setStocks(res.stocks);
        }
      })
      .catch(() => {
        // Keep cached catalog on failure
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return { stocks, loading };
}
