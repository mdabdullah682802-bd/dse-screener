// Direct live prices from DSE (works inside the Android app via native HTTP).
// In a normal browser DSE blocks the request (CORS), so the caller falls back to GitHub data.
const LIVE_URL = 'https://old.dsebd.org/latest_share_price_scroll_l.php';

const num = (t) => {
  const n = parseFloat(String(t ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
};

// Parse the DSE "latest share price" page into { CODE: {...} }
export function parseLiveHtml(html, DOMParserImpl = DOMParser) {
  const doc = new DOMParserImpl().parseFromString(html, 'text/html');
  let table = doc.querySelector('table.shares-table');
  if (!table) {
    // fallback: the table with the most rows
    table = [...doc.querySelectorAll('table')].sort((a, b) => b.rows.length - a.rows.length)[0];
  }
  if (!table) throw new Error('price table not found');
  const out = {};
  for (const row of table.querySelectorAll('tr')) {
    if (row.querySelector('th')) continue;
    const td = [...row.querySelectorAll('td')].map((c) => (c.textContent || '').replace(/\s+/g, ''));
    if (td.length < 11) continue;
    const code = td[1];
    if (!code) continue;
    out[code] = {
      ltp: num(td[2]), high: num(td[3]), low: num(td[4]), closep: num(td[5]), ycp: num(td[6]),
      trades: num(td[8]), valueMn: num(td[9]), volume: num(td[10]),
    };
  }
  if (Object.keys(out).length < 100) throw new Error('too few rows: ' + Object.keys(out).length);
  return out;
}

export async function fetchLive(signal) {
  const res = await fetch(LIVE_URL, { cache: 'no-store', signal });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const html = await res.text();
  return parseLiveHtml(html);
}

// Overlay live numbers on a stock record. Percent change is computed here.
export function applyLive(s, live) {
  const l = live && live[s.code];
  if (!l) return s;
  const ycp = l.ycp > 0 ? l.ycp : s.ycp;
  const price = l.ltp > 0 ? l.ltp : l.closep > 0 ? l.closep : ycp;
  return {
    ...s,
    ltp: price,
    ycp,
    high: l.high > 0 ? l.high : s.high,
    low: l.low > 0 ? l.low : s.low,
    valueMn: l.valueMn ?? s.valueMn,
    volume: l.volume ?? s.volume,
    trades: l.trades ?? s.trades,
  };
}