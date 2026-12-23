export function formatPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '--';
  }
  if (value >= 1000) {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: Number.isInteger(value) ? 0 : 1,
      maximumFractionDigits: 2,
    });
  }
  if (value >= 100) {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
    });
  }
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatSignedChange(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '--';
  }
  if (Math.abs(value) < 1e-6) return '0.00';
  const sign = value > 0 ? '+' : '-';
  const abs = Math.abs(value);
  if (abs >= 100) {
    return `${sign}${abs.toFixed(1)}`;
  }
  return `${sign}${abs.toFixed(2)}`;
}

export function formatSignedPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '--%';
  }
  if (Math.abs(value) < 1e-6) return '0.00%';
  const sign = value > 0 ? '+' : '-';
  return `${sign}${Math.abs(value).toFixed(2)}%`;
}

export function formatVolume(lots: number | null | undefined): string {
  if (lots === null || lots === undefined || !Number.isFinite(lots)) {
    return '--';
  }
  return Math.round(lots).toLocaleString('en-US');
}

export function formatCompactVolume(lots: number | null | undefined): string {
  if (lots === null || lots === undefined || !Number.isFinite(lots)) {
    return '--';
  }
  const n = Math.round(lots);
  if (n >= 100000) {
    return `${(n / 10000).toFixed(1)}萬`;
  }
  return n.toLocaleString('en-US');
}

export function getTrendClass(change: number | null | undefined): 'up' | 'down' | 'flat' {
  if (change === null || change === undefined || !Number.isFinite(change)) {
    return 'flat';
  }
  if (change > 1e-6) return 'up';
  if (change < -1e-6) return 'down';
  return 'flat';
}

export function formatTimestamp(ts: number | null): string {
  if (!ts) return '--:--:--';
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(ts));
}
