// Transparent mathematical screening model. It is NOT a prediction of future prices.
// Inputs: only current and historical numbers published by DSE.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const r1 = (x) => Math.round(x * 10) / 10;

// Reference valuation levels computed from EPS and NAV (estimates, can be wrong)
export function valuation(eps, nav) {
  if (!(eps > 0) || !(nav > 0)) return null;
  const graham = Math.sqrt(22.5 * eps * nav); // Graham number
  const pe10 = eps * 10;
  const pe15 = eps * 15;
  const v = [graham, pe10, pe15].sort((a, b) => a - b);
  return { graham, pe10, pe15, low: v[0], high: v[2] };
}

// Returns null when the stock is not eligible for the model list.
export function modelEval(s, d) {
  const cat = s.category;
  if (cat !== 'A' && cat !== 'B') return null;
  if (!d.healthy || !s.ltp) return null;
  const avgValMn = s.avgVolume30 && s.ltp ? (s.avgVolume30 * s.ltp) / 1e6 : (s.valueMn ?? 0);
  if (avgValMn < 0.5) return null; // too thinly traded

  // Quality (max 30)
  const fin = (s.financials || []).filter((x) => x.eps != null).slice(0, 5);
  const posRatio = fin.length ? fin.filter((x) => x.eps > 0).length / fin.length : 0;
  const growth = d.epsGrowth == null ? 0.4 : clamp((d.epsGrowth + 20) / 50);
  const quality = 12 * posRatio + 8 * growth + (cat === 'A' ? 10 : 5);

  // Valuation (max 30)
  const val = valuation(d.eps, d.nav);
  const peS = d.pe == null ? 0 : clamp((25 - d.pe) / 17);
  const pbS = d.pb == null ? 0 : clamp((4 - d.pb) / 3);
  const gS = val ? clamp((1.5 - s.ltp / val.graham) / 0.7) : 0;
  const value = 10 * peS + 8 * pbS + 12 * gS;

  // Dividend (max 25)
  const dv = s.dividend || {};
  let dividend = 10 * clamp((d.divYears || 0) / 5) + 8 * clamp((dv.avg3 ?? 0) / 15) + 7 * clamp((d.yieldNow ?? 0) / 6);
  if (d.payout != null && d.payout > 100) dividend -= 4;
  dividend = Math.max(0, dividend);

  // Liquidity and size (max 15)
  const liq = 8 * clamp(Math.log10(avgValMn / 0.5) / Math.log10(20));
  const size = s.marketCapMn ? 7 * clamp(Math.log10(s.marketCapMn / 500) / Math.log10(20)) : 0;
  const liquidity = liq + size;

  const score = quality + value + dividend + liquidity;
  return {
    score: Math.round(score),
    parts: { quality: r1(quality), value: r1(value), dividend: r1(dividend), liquidity: r1(liquidity) },
    val,
    avgValMn,
  };
}

export function topPicks(rows, n = 10, minScore = 50) {
  return rows
    .map((r) => ({ ...r, m: modelEval(r.s, r.d) }))
    .filter((r) => r.m && r.m.score >= minScore)
    .sort((a, b) => b.m.score - a.m.score || a.s.code.localeCompare(b.s.code))
    .slice(0, n);
}

// Where the current price sits relative to the reference range (neutral description)
export function bandPosition(price, val) {
  if (!val || !price) return null;
  if (price < val.low) return { kind: 'below', pct: ((val.low - price) / val.low) * 100 };
  if (price > val.high) return { kind: 'above', pct: ((price - val.high) / val.high) * 100 };
  return { kind: 'inside', pct: 0 };
}