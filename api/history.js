import {
  fetchJson,
  getMarketStatus,
  getTaipeiParts,
  historyMonthCache,
  parseNum,
  rocDateToIso,
  setCorsAndCacheHeaders,
} from './_lib/twse.js';

const IMMUTABLE_MONTH_TTL = 24 * 60 * 60 * 1000; // 24h for past months
const CURRENT_MONTH_TTL_OPEN = 60 * 1000; // 1m during trading hours
const CURRENT_MONTH_TTL_CLOSED = 10 * 60 * 1000; // 10m after hours

function getRecentMonths(count, now = new Date()) {
  const tp = getTaipeiParts(now);
  const months = [];
  let y = tp.year;
  let m = tp.month;
  for (let i = 0; i < count; i++) {
    months.push({
      year: y,
      month: m,
      ym: `${y}${String(m).padStart(2, '0')}`,
      isCurrent: i === 0,
    });
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return months.reverse(); // chronological order
}

function parseTwseRows(data) {
  if (!data || data.stat !== 'OK' || !Array.isArray(data.data)) {
    return [];
  }
  const rows = [];
  for (const r of data.data) {
    // ["115/12/01","40,249,937","92,405,821,913","2,270.00","2,335.00","2,270.00","2,280.00"," 0.00","104,751",""]
    const time = rocDateToIso(r[0]);
    const shares = parseNum(r[1]);
    const open = parseNum(r[3]);
    const high = parseNum(r[4]);
    const low = parseNum(r[5]);
    const close = parseNum(r[6]);
    if (!time || open === null || high === null || low === null || close === null) continue;
    if (open <= 0 || high <= 0 || low <= 0 || close <= 0) continue;
    rows.push({
      time,
      open,
      high,
      low,
      close,
      volume: shares !== null ? Math.round(shares / 1000) : 0, // convert shares -> lots (張)
    });
  }
  return rows;
}

function parseTpexRows(data) {
  const table = data?.tables?.[0];
  const rawRows = table?.data || data?.aaData;
  if (!Array.isArray(rawRows)) {
    return [];
  }
  const rows = [];
  for (const r of rawRows) {
    // ["115/12/01","19,698","2,468,821","128.50","130.50","122.50","123.00","-5.50","13,505"]
    // Note: TPEx column 1 is already 成交張數 (lots)!
    const time = rocDateToIso(r[0]);
    const lots = parseNum(r[1]);
    const open = parseNum(r[3]);
    const high = parseNum(r[4]);
    const low = parseNum(r[5]);
    const close = parseNum(r[6]);
    if (!time || open === null || high === null || low === null || close === null) continue;
    if (open <= 0 || high <= 0 || low <= 0 || close <= 0) continue;
    rows.push({
      time,
      open,
      high,
      low,
      close,
      volume: lots !== null ? Math.round(lots) : 0,
    });
  }
  return rows;
}

async function fetchMonthHistory(code, market, year, month, isCurrent, marketStatus) {
  const ym = `${year}${String(month).padStart(2, '0')}`;
  const cacheKey = `${market}_${code}_${ym}`;

  const fresh = historyMonthCache.getFresh(cacheKey);
  if (fresh) {
    return { candles: fresh.value, stale: false, failed: false };
  }

  try {
    let candles = [];
    if (market === 'otc') {
      const dateStr = `${year}/${String(month).padStart(2, '0')}/01`;
      const url = `https://www.tpex.org.tw/www/zh-tw/afterTrading/tradingStock?code=${encodeURIComponent(
        code
      )}&date=${encodeURIComponent(dateStr)}&response=json`;
      const data = await fetchJson(url, {
        timeoutMs: 7500,
        headers: { Referer: 'https://www.tpex.org.tw/' },
      });
      candles = parseTpexRows(data);
    } else {
      const dateStr = `${ym}01`;
      const url = `https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY?date=${dateStr}&stockNo=${encodeURIComponent(
        code
      )}&response=json`;
      const data = await fetchJson(url, {
        timeoutMs: 7500,
        headers: { Referer: 'https://www.twse.com.tw/' },
      });
      candles = parseTwseRows(data);
    }

    const ttl = isCurrent
      ? marketStatus.shouldPoll
        ? CURRENT_MONTH_TTL_OPEN
        : CURRENT_MONTH_TTL_CLOSED
      : IMMUTABLE_MONTH_TTL;

    // Cache valid responses (and empty past months for 1h so newly IPO'd stocks don't re-hit)
    historyMonthCache.set(cacheKey, candles, candles.length > 0 ? ttl : 60 * 60 * 1000);
    return { candles, stale: false, failed: false };
  } catch {
    const stale = historyMonthCache.getStale(cacheKey);
    if (stale) {
      return { candles: stale.value, stale: true, failed: false };
    }
    return { candles: [], stale: true, failed: true };
  }
}

async function fetchTodayLiveCandle(code, market) {
  try {
    const exCh = `${market}_${code}.tw`;
    const url = `https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${encodeURIComponent(
      exCh
    )}&json=1&delay=0&_=${Date.now()}`;
    const data = await fetchJson(url, {
      timeoutMs: 4500,
      headers: { Referer: 'https://mis.twse.com.tw/stock/fibest.jsp' },
    });
    const item = data?.msgArray?.[0];
    if (!item) return null;
    const time = rocDateToIso(item.d);
    const open = parseNum(item.o);
    const high = parseNum(item.h);
    const low = parseNum(item.l);
    const close = parseNum(item.z) ?? parseNum(item.pz);
    const volume = parseNum(item.v);
    if (!time || open === null || high === null || low === null || close === null) return null;
    if (open <= 0 || high <= 0 || low <= 0 || close <= 0) return null;
    return {
      time,
      open,
      high,
      low,
      close,
      volume: volume !== null ? Math.round(volume) : 0,
    };
  } catch {
    return null;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
    const code = String(url.searchParams.get('code') || '')
      .trim()
      .toUpperCase();
    const marketParam = String(url.searchParams.get('market') || 'tse')
      .trim()
      .toLowerCase();
    const market = marketParam === 'otc' ? 'otc' : 'tse';
    const rawMonths = Number(url.searchParams.get('months') || '8');
    const monthsCount = Math.min(Math.max(Number.isFinite(rawMonths) ? Math.round(rawMonths) : 8, 1), 24);

    if (!/^[A-Z0-9]{2,8}$/.test(code)) {
      setCorsAndCacheHeaders(res, 'no-store');
      res.statusCode = 400;
      return res.end(JSON.stringify({ error: 'Invalid stock code', candles: [] }));
    }

    const months = getRecentMonths(monthsCount);
    const allCandles = [];
    let anyStale = false;
    let failedMonths = 0;

    // Fetch in small staggered chunks (3 at a time) to avoid TWSE/TPEx rate limiting
    const concurrency = 3;
    for (let i = 0; i < months.length; i += concurrency) {
      const chunk = months.slice(i, i + concurrency);
      const results = await Promise.all(
        chunk.map((m) =>
          fetchMonthHistory(code, market, m.year, m.month, m.isCurrent, marketStatus)
        )
      );
      for (const r of results) {
        if (r.stale) anyStale = true;
        if (r.failed) failedMonths += 1;
        allCandles.push(...r.candles);
      }
      if (i + concurrency < months.length) {
        await sleep(100);
      }
    }

    // Deduplicate by date and sort chronologically
    const byDate = new Map();
    for (const c of allCandles) {
      byDate.set(c.time, c);
    }

    // Merge today's live candle from MIS so intraday or post-close before STOCK_DAY updates is reflected
    const liveCandle = await fetchTodayLiveCandle(code, market);
    if (liveCandle) {
      const existing = byDate.get(liveCandle.time);
      if (!existing || marketStatus.shouldPoll) {
        byDate.set(liveCandle.time, liveCandle);
      }
    }

    const candles = Array.from(byDate.values()).sort((a, b) => a.time.localeCompare(b.time));

    setCorsAndCacheHeaders(
      res,
      anyStale
        ? 'public, s-maxage=30, stale-while-revalidate=600'
        : marketStatus.shouldPoll
        ? 'public, s-maxage=60, stale-while-revalidate=600'
        : 'public, s-maxage=600, stale-while-revalidate=3600'
    );
    res.statusCode = 200;
    return res.end(
      JSON.stringify({
        code,
        market,
        months: monthsCount,
        stale: anyStale,
        partial: failedMonths > 0,
        count: candles.length,
        updatedAt: Date.now(),
        candles,
      })
    );
  } catch (err) {
    setCorsAndCacheHeaders(res, 'no-store');
    res.statusCode = 200;
    return res.end(
      JSON.stringify({
        stale: true,
        error: err instanceof Error ? err.message : 'History fetch failed',
        candles: [],
      })
    );
  }
}
