import { loadStockCatalog, setCorsAndCacheHeaders } from './_lib/twse.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    setCorsAndCacheHeaders(res, 'no-store');
    res.statusCode = 204;
    return res.end();
  }

  try {
    const url = new URL(req.url, 'http://localhost');
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const limitParam = Number(url.searchParams.get('limit') || '0');

    const { stocks, stale, updatedAt } = await loadStockCatalog();

    let result = stocks;
    if (q) {
      const exactCode = [];
      const prefixCode = [];
      const nameMatch = [];
      for (const s of stocks) {
        const codeLower = s.code.toLowerCase();
        const nameLower = s.name.toLowerCase();
        if (codeLower === q) {
          exactCode.push(s);
        } else if (codeLower.startsWith(q)) {
          prefixCode.push(s);
        } else if (codeLower.includes(q) || nameLower.includes(q)) {
          nameMatch.push(s);
        }
      }
      result = [...exactCode, ...prefixCode, ...nameMatch];
      if (limitParam > 0) {
        result = result.slice(0, limitParam);
      }
    }

    setCorsAndCacheHeaders(
      res,
      stale
        ? 'public, s-maxage=60, stale-while-revalidate=600'
        : 'public, s-maxage=3600, stale-while-revalidate=86400'
    );
    res.statusCode = 200;
    return res.end(
      JSON.stringify({
        count: result.length,
        stale,
        updatedAt,
        stocks: result,
      })
    );
  } catch (err) {
    setCorsAndCacheHeaders(res, 'no-store');
    res.statusCode = 200;
    return res.end(
      JSON.stringify({
        count: 0,
        stale: true,
        error: err instanceof Error ? err.message : 'Failed to load stock catalog',
        stocks: [],
      })
    );
  }
}
