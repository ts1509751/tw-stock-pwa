import {
  calcLimitPrices,
  dailySnapshotMap,
  fetchJson,
  getMarketStatus,
  lastGoodQuotes,
  loadStockCatalog,
  parseNum,
  quotesCache,
  rocDateToIso,
  roundPrice,
  setCorsAndCacheHeaders,
} from './_lib/twse.js';

function parseFirstOrderBookPrice(raw) {
  if (!raw) return null;
  const parts = String(raw).split('_').filter(Boolean);
  for (const p of parts) {
    const n = parseNum(p);
    if (n !== null && n > 0) return n;
  }
  return null;
}

function normalizeMisItem(item, marketHint) {
  const code = String(item.c || '').trim();
  const rawEx = String(item.ex || marketHint || '').toLowerCase();
  const market = rawEx === 'otc' ? 'otc' : 'tse';
  const key = `${market}_${code}`;
  const prevGood = lastGoodQuotes.get(key);
  const dailyFallback = dailySnapshotMap.get(key);

  const name = String(item.n || prevGood?.name || dailyFallback?.name || code).trim();
  const prevClose = parseNum(item.y) ?? prevGood?.prevClose ?? dailyFallback?.prevClose ?? null;
  const open = parseNum(item.o) ?? (prevGood?.date === rocDateToIso(item.d) ? prevGood?.open : null);
  const high = parseNum(item.h) ?? (prevGood?.date === rocDateToIso(item.d) ? prevGood?.high : null);
  const low = parseNum(item.l) ?? (prevGood?.date === rocDateToIso(item.d) ? prevGood?.low : null);
  const volume = parseNum(item.v) ?? (prevGood?.date === rocDateToIso(item.d) ? prevGood?.volume : 0);

  const tradeDate = rocDateToIso(item.d) || prevGood?.date || dailyFallback?.date || null;
  const tradeTime = String(item.t || prevGood?.time || '').trim() || null;

  const zPrice = parseNum(item.z);
  const pzPrice = parseNum(item.pz);
  const bidPrice = parseFirstOrderBookPrice(item.b);
  const askPrice = parseFirstOrderBookPrice(item.a);

  let price = zPrice ?? pzPrice;
  let priceSource = zPrice !== null ? 'live' : pzPrice !== null ? 'pz' : 'fallback';

  if (price === null && prevGood && prevGood.date === tradeDate && prevGood.price !== null) {
    price = prevGood.price;
    priceSource = 'cached';
  }
  if (price === null) {
    price = bidPrice ?? askPrice ?? prevClose ?? dailyFallback?.price ?? null;
    priceSource = prevClose !== null && price === prevClose ? 'prev_close' : 'orderbook';
  }

  let limitUp = parseNum(item.u);
  let limitDown = parseNum(item.w);
  if ((limitUp === null || limitDown === null) && prevClose !== null) {
    const calc = calcLimitPrices(prevClose);
    if (limitUp === null) limitUp = calc.limitUp;
    if (limitDown === null) limitDown = calc.limitDown;
  }

  const change =
    price !== null && prevClose !== null ? roundPrice(price - prevClose) : 0;
  const changePct =
    price !== null && prevClose !== null && prevClose > 0
      ? roundPrice(((price - prevClose) / prevClose) * 100)
      : 0;

  const isLimitUp =
    price !== null && limitUp !== null && Math.abs(price - limitUp) < 0.005;
  const isLimitDown =
    price !== null && limitDown !== null && Math.abs(price - limitDown) < 0.005;

  const quote = {
    code,
    name,
    market,
    price,
    prevClose,
    open: open ?? price,
    high: high ?? price,
    low: low ?? price,
    volume: volume ?? 0,
    change,
    changePct,
    limitUp,
    limitDown,
    isLimitUp,
    isLimitDown,
    date: tradeDate,
    time: tradeTime,
    priceSource,
    stale: false,
  };

  if (price !== null && price > 0) {
    lastGoodQuotes.set(key, quote);
  }
  return quote;
}

function parseRequestedSymbols(rawSymbols) {
  const parts = rawSymbols
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 60);

  const parsed = [];
  const seen = new Set();

  for (const raw of parts) {
    let market = null;
    let code = raw;
    if (raw.includes('_')) {
      const [m, c] = raw.split('_');
      if (m === 'tse' || m === 'otc') {
        market = m;
        code = c;
      }
    }
    code = code.replace(/\.tw$/i, '').trim().toUpperCase();
    if (!/^[A-Z0-9]{2,8}$/.test(code)) continue;
    const key = `${market || 'auto'}_${code}`;
    if (seen.has(key)) continue;
    seen.add(key);
    parsed.push({ market, code });
  }
  return parsed;
}

async function fetchMisBatch(exChList) {
  const exCh = exChList.join('|');
  const url = `https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${encodeURIComponent(
    exCh
  )}&json=1&delay=0&_=${Date.now()}`;
  const data = await fetchJson(url, {
    timeoutMs: 6500,
    headers: {
      Referer: 'https://mis.twse.com.tw/stock/fibest.jsp',
    },
  });
  if (!data || !Array.isArray(data.msgArray)) {
    throw new Error('Invalid MIS response');
  }
  return data.msgArray;
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    setCorsAndCacheHeaders(res, 'no-store');
    res.statusCode = 204;
    return res.end();
  }

  const marketStatus = getMarketStatus();

  try {
    const url = new URL(req.url, 'http://localhost');
    const symbolsParam = url.searchParams.get('symbols') || '';
    const requested = parseRequestedSymbols(symbolsParam);

    if (requested.length === 0) {
      setCorsAndCacheHeaders(res, 'no-store');
      res.statusCode = 200;
      return res.end(
        JSON.stringify({
          marketStatus,
          stale: false,
          source: 'empty',
          updatedAt: Date.now(),
          quotes: [],
        })
      );
    }

    const cacheKey = requested.map((r) => `${r.market || 'auto'}_${r.code}`).sort().join(',');
    const ttlMs = marketStatus.shouldPoll ? 5000 : 60000;
    const fresh = quotesCache.getFresh(cacheKey);
    if (fresh) {
      setCorsAndCacheHeaders(
        res,
        marketStatus.shouldPoll
          ? 'public, s-maxage=5, stale-while-revalidate=30'
          : 'public, s-maxage=60, stale-while-revalidate=600'
      );
      res.statusCode = 200;
      return res.end(
        JSON.stringify({
          marketStatus,
          stale: fresh.value.stale,
          source: 'memory_cache',
          updatedAt: fresh.updatedAt,
          quotes: fresh.value.quotes,
        })
      );
    }

    // Build ex_ch list; if market is unknown, query both tse and otc
    const exChList = [];
    for (const r of requested) {
      if (r.market) {
        exChList.push(`${r.market}_${r.code}.tw`);
      } else {
        exChList.push(`tse_${r.code}.tw`, `otc_${r.code}.tw`);
      }
    }

    // Chunk into batches of 30 to avoid MIS URL length or rate limits
    const batches = [];
    for (let i = 0; i < exChList.length; i += 30) {
      batches.push(exChList.slice(i, i + 30));
    }

    let upstreamFailed = false;
    const quoteMap = new Map();

    const batchResults = await Promise.allSettled(batches.map((b) => fetchMisBatch(b)));
    for (const br of batchResults) {
      if (br.status === 'fulfilled') {
        for (const item of br.value) {
          if (!item || !item.c) continue;
          const q = normalizeMisItem(item);
          // Only overwrite if this record has a valid price or we don't have one yet
          const existing = quoteMap.get(`${q.market}_${q.code}`);
          if (!existing || (q.price !== null && existing.price === null)) {
            quoteMap.set(`${q.market}_${q.code}`, q);
          }
          // Also index by bare code for auto-market lookups
          if (!quoteMap.has(`auto_${q.code}`) || (q.price !== null && quoteMap.get(`auto_${q.code}`).price === null)) {
            quoteMap.set(`auto_${q.code}`, q);
          }
        }
      } else {
        upstreamFailed = true;
      }
    }

    // Fill any missing symbols from lastGoodQuotes or dailySnapshotMap
    const missing = requested.filter((r) => {
      const k = `${r.market || 'auto'}_${r.code}`;
      const found = quoteMap.get(k);
      return !found || found.price === null;
    });

    if (missing.length > 0 && dailySnapshotMap.size === 0) {
      // Populate daily snapshot fallback on demand when MIS missed symbols
      await loadStockCatalog().catch(() => {});
    }

    let anyStale = upstreamFailed;
    const orderedQuotes = [];

    for (const r of requested) {
      const exactKey = r.market ? `${r.market}_${r.code}` : `auto_${r.code}`;
      let q = quoteMap.get(exactKey);

      if (!q || q.price === null) {
        // Try lastGoodQuotes
        const cached =
          (r.market && lastGoodQuotes.get(`${r.market}_${r.code}`)) ||
          lastGoodQuotes.get(`tse_${r.code}`) ||
          lastGoodQuotes.get(`otc_${r.code}`);
        if (cached) {
          q = { ...cached, stale: true, priceSource: 'cached' };
          anyStale = true;
        } else {
          // Try dailySnapshotMap
          const snap =
            (r.market && dailySnapshotMap.get(`${r.market}_${r.code}`)) ||
            dailySnapshotMap.get(`tse_${r.code}`) ||
            dailySnapshotMap.get(`otc_${r.code}`);
          if (snap) {
            const isLimitUp =
              snap.price !== null && snap.limitUp !== null && Math.abs(snap.price - snap.limitUp) < 0.005;
            const isLimitDown =
              snap.price !== null && snap.limitDown !== null && Math.abs(snap.price - snap.limitDown) < 0.005;
            q = { ...snap, isLimitUp, isLimitDown, stale: true, priceSource: 'daily_fallback' };
            anyStale = true;
          }
        }
      }

      if (q) {
        orderedQuotes.push(q);
      }
    }

    if (orderedQuotes.length > 0) {
      quotesCache.set(cacheKey, { quotes: orderedQuotes, stale: anyStale }, ttlMs);
    }

    setCorsAndCacheHeaders(
      res,
      anyStale
        ? 'public, s-maxage=10, stale-while-revalidate=60'
        : marketStatus.shouldPoll
        ? 'public, s-maxage=5, stale-while-revalidate=30'
        : 'public, s-maxage=60, stale-while-revalidate=600'
    );
    res.statusCode = 200;
    return res.end(
      JSON.stringify({
        marketStatus,
        stale: anyStale,
        source: upstreamFailed ? 'fallback' : 'mis',
        updatedAt: Date.now(),
        quotes: orderedQuotes,
      })
    );
  } catch (err) {
    setCorsAndCacheHeaders(res, 'no-store');
    res.statusCode = 200;
    return res.end(
      JSON.stringify({
        marketStatus,
        stale: true,
        source: 'error_fallback',
        error: err instanceof Error ? err.message : 'Quote fetch error',
        updatedAt: Date.now(),
        quotes: [],
      })
    );
  }
}
