import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchQuotes, readCachedQuotes } from '../services/api';
import type { MarketStatus, MarketType, Quote } from '../types/stock';

const POLL_INTERVAL_SECONDS = 10;

export function useQuotes(symbols: Array<{ code: string; market: MarketType }>) {
  const [quotesMap, setQuotesMap] = useState<Record<string, Quote>>(() => readCachedQuotes());
  const [marketStatus, setMarketStatus] = useState<MarketStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [stale, setStale] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(POLL_INTERVAL_SECONDS);

  const symbolKey = useMemo(
    () =>
      Array.from(new Set(symbols.map((s) => `${s.market}_${s.code}`)))
        .sort()
        .join(','),
    [symbols]
  );

  const symbolsRef = useRef(symbols);
  symbolsRef.current = symbols;

  const isFetchingRef = useRef(false);

  const loadQuotes = useCallback(async (silent = false) => {
    const list = symbolsRef.current;
    if (list.length === 0) return;
    if (isFetchingRef.current) return;

    isFetchingRef.current = true;
    if (!silent) setLoading(true);

    try {
      const resp = await fetchQuotes(list);
      if (resp.marketStatus) {
        setMarketStatus(resp.marketStatus);
      }
      if (resp.quotes && resp.quotes.length > 0) {
        setQuotesMap((prev) => {
          const next = { ...prev };
          for (const q of resp.quotes) {
            const k = `${q.market}_${q.code}`;
            // Preserve previous good quote if new one lacks price
            if (q.price === null && prev[k]?.price !== null) {
              next[k] = { ...prev[k], stale: true };
            } else {
              next[k] = q;
            }
          }
          return next;
        });
        setLastUpdated(resp.updatedAt || Date.now());
      }
      setStale(Boolean(resp.stale));
      setErrorMsg(resp.error ? '資料暫時限流，已顯示最後快取報價' : null);
    } catch {
      setStale(true);
      setErrorMsg('暫時無法連線至報價伺服器，已顯示最後一筆資料');
    } finally {
      isFetchingRef.current = false;
      setLoading(false);
      setCountdown(POLL_INTERVAL_SECONDS);
    }
  }, []);

  // Fetch immediately whenever the tracked symbols change
  useEffect(() => {
    if (!symbolKey) return;
    void loadQuotes(false);
  }, [symbolKey, loadQuotes]);

  // Auto-poll every 10 seconds during Taiwan market hours (pause when tab is hidden)
  const shouldPoll = marketStatus?.shouldPoll ?? false;

  useEffect(() => {
    if (!symbolKey || !shouldPoll) {
      setCountdown(POLL_INTERVAL_SECONDS);
      return;
    }

    const tick = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      setCountdown((prev) => {
        if (prev <= 1) {
          void loadQuotes(true);
          return POLL_INTERVAL_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(tick);
  }, [symbolKey, shouldPoll, loadQuotes]);

  // Refresh when returning to foreground on mobile PWA
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && symbolsRef.current.length > 0) {
        void loadQuotes(true);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [loadQuotes]);

  return {
    quotesMap,
    marketStatus,
    loading,
    stale,
    lastUpdated,
    errorMsg,
    countdown,
    refresh: () => loadQuotes(false),
  };
}
