/* MASTER CHART - indicator math. Every function takes candles [{time,open,high,low,close,volume}]
   and returns arrays lined up with the candles (null while warming up). Pure math, no chart code. */
(function (root) {
  const src = (c, s) => c.map(b => s === 'open' ? b.open : s === 'high' ? b.high : s === 'low' ? b.low :
    s === 'hl2' ? (b.high + b.low) / 2 : s === 'hlc3' ? (b.high + b.low + b.close) / 3 :
    s === 'ohlc4' ? (b.open + b.high + b.low + b.close) / 4 : b.close);

  function sma(x, n) {
    const o = Array(x.length).fill(null); let s = 0, k = 0;
    for (let i = 0; i < x.length; i++) {
      if (x[i] == null) { s = 0; k = 0; continue; }
      s += x[i]; k++;
      if (k > n) { s -= x[i - n]; k = n; }
      if (k === n) o[i] = s / n;
    }
    return o;
  }
  function ema(x, n) {
    const o = Array(x.length).fill(null), a = 2 / (n + 1); let p = null, seed = [], start = false;
    for (let i = 0; i < x.length; i++) {
      if (x[i] == null) continue;
      if (!start) { seed.push(x[i]); if (seed.length === n) { p = seed.reduce((u, v) => u + v, 0) / n; o[i] = p; start = true; } continue; }
      p = x[i] * a + p * (1 - a); o[i] = p;
    }
    return o;
  }
  function rma(x, n) {          // Wilder smoothing (RSI, ATR, ADX)
    const o = Array(x.length).fill(null); let p = null, seed = [];
    for (let i = 0; i < x.length; i++) {
      if (x[i] == null) continue;
      if (p == null) { seed.push(x[i]); if (seed.length === n) { p = seed.reduce((u, v) => u + v, 0) / n; o[i] = p; } continue; }
      p = (p * (n - 1) + x[i]) / n; o[i] = p;
    }
    return o;
  }
  function wma(x, n) {
    const o = Array(x.length).fill(null), d = n * (n + 1) / 2;
    for (let i = n - 1; i < x.length; i++) {
      let s = 0, ok = true;
      for (let j = 0; j < n; j++) { const v = x[i - j]; if (v == null) { ok = false; break; } s += v * (n - j); }
      if (ok) o[i] = s / d;
    }
    return o;
  }
  function hma(x, n) {
    const a = wma(x, Math.max(1, Math.round(n / 2))), b = wma(x, n);
    return wma(a.map((v, i) => v == null || b[i] == null ? null : 2 * v - b[i]), Math.max(1, Math.round(Math.sqrt(n))));
  }
  function dema(x, n) { const e1 = ema(x, n), e2 = ema(e1, n); return e1.map((v, i) => v == null || e2[i] == null ? null : 2 * v - e2[i]); }
  function tema(x, n) { const e1 = ema(x, n), e2 = ema(e1, n), e3 = ema(e2, n); return e1.map((v, i) => e3[i] == null ? null : 3 * v - 3 * e2[i] + e3[i]); }
  function vwma(c, n, s) {
    const x = src(c, s), o = Array(c.length).fill(null);
    for (let i = n - 1; i < c.length; i++) { let pv = 0, v = 0; for (let j = 0; j < n; j++) { pv += x[i - j] * c[i - j].volume; v += c[i - j].volume; } o[i] = v ? pv / v : x[i]; }
    return o;
  }
  function stdev(x, n) {
    const m = sma(x, n);
    return x.map((_, i) => { if (m[i] == null) return null; let s = 0; for (let j = 0; j < n; j++) s += (x[i - j] - m[i]) ** 2; return Math.sqrt(s / n); });
  }
  function tr(c) { return c.map((b, i) => i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - c[i - 1].close), Math.abs(b.low - c[i - 1].close))); }
  function atr(c, n) { return rma(tr(c), n); }
  function highest(x, n) { return x.map((_, i) => i < n - 1 ? null : Math.max(...x.slice(i - n + 1, i + 1))); }
  function lowest(x, n) { return x.map((_, i) => i < n - 1 ? null : Math.min(...x.slice(i - n + 1, i + 1))); }

  const MA = { SMA: sma, EMA: ema, WMA: wma, HMA: hma, DEMA: dema, TEMA: tema, RMA: rma };
  const ma = (type, x, n) => (MA[type] || sma)(x, n);

  function rsi(x, n) {
    const up = x.map((v, i) => i === 0 ? null : Math.max(v - x[i - 1], 0)), dn = x.map((v, i) => i === 0 ? null : Math.max(x[i - 1] - v, 0));
    const u = rma(up, n), d = rma(dn, n);
    return x.map((_, i) => u[i] == null ? null : d[i] === 0 ? 100 : 100 - 100 / (1 + u[i] / d[i]));
  }
  function macd(x, f, s, sig) {
    const a = ema(x, f), b = ema(x, s), m = a.map((v, i) => v == null || b[i] == null ? null : v - b[i]);
    const g = ema(m, sig); return { macd: m, signal: g, hist: m.map((v, i) => v == null || g[i] == null ? null : v - g[i]) };
  }
  function stoch(c, k, ks, d) {
    const hi = highest(c.map(b => b.high), k), lo = lowest(c.map(b => b.low), k);
    const raw = c.map((b, i) => hi[i] == null ? null : hi[i] === lo[i] ? 50 : 100 * (b.close - lo[i]) / (hi[i] - lo[i]));
    const K = sma(raw, ks); return { k: K, d: sma(K, d) };
  }
  function stochRsi(x, rl, sl, k, d) {
    const r = rsi(x, rl), o = r.map((v, i) => {
      if (v == null || i < rl + sl - 1) return null; const w = r.slice(i - sl + 1, i + 1); if (w.some(z => z == null)) return null;
      const h = Math.max(...w), l = Math.min(...w); return h === l ? 50 : 100 * (v - l) / (h - l);
    });
    const K = sma(o, k); return { k: K, d: sma(K, d) };
  }
  function cci(c, n) {
    const tp = src(c, 'hlc3'), m = sma(tp, n);
    return tp.map((v, i) => { if (m[i] == null) return null; let md = 0; for (let j = 0; j < n; j++) md += Math.abs(tp[i - j] - m[i]); md /= n; return md ? (v - m[i]) / (0.015 * md) : 0; });
  }
  function willr(c, n) {
    const hi = highest(c.map(b => b.high), n), lo = lowest(c.map(b => b.low), n);
    return c.map((b, i) => hi[i] == null ? null : hi[i] === lo[i] ? -50 : -100 * (hi[i] - b.close) / (hi[i] - lo[i]));
  }
  function adx(c, n) {
    const p = [null], m = [null];
    for (let i = 1; i < c.length; i++) {
      const u = c[i].high - c[i - 1].high, d = c[i - 1].low - c[i].low;
      p.push(u > d && u > 0 ? u : 0); m.push(d > u && d > 0 ? d : 0);
    }
    const t = rma(tr(c).map((v, i) => i === 0 ? null : v), n), P = rma(p, n), M = rma(m, n);
    const pdi = t.map((v, i) => v ? 100 * P[i] / v : null), mdi = t.map((v, i) => v ? 100 * M[i] / v : null);
    const dx = pdi.map((v, i) => v == null || mdi[i] == null ? null : (v + mdi[i]) === 0 ? 0 : 100 * Math.abs(v - mdi[i]) / (v + mdi[i]));
    return { adx: rma(dx, n), pdi, mdi };
  }
  function obv(c) { let s = 0; return c.map((b, i) => { if (i) s += b.close > c[i - 1].close ? b.volume : b.close < c[i - 1].close ? -b.volume : 0; return s; }); }
  function mfi(c, n) {
    const tp = src(c, 'hlc3');
    return c.map((_, i) => {
      if (i < n) return null; let pos = 0, neg = 0;
      for (let j = i - n + 1; j <= i; j++) { const f = tp[j] * c[j].volume; if (tp[j] > tp[j - 1]) pos += f; else if (tp[j] < tp[j - 1]) neg += f; }
      return neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
    });
  }
  function cmf(c, n) {
    const mfv = c.map(b => b.high === b.low ? 0 : ((b.close - b.low) - (b.high - b.close)) / (b.high - b.low) * b.volume);
    return c.map((_, i) => { if (i < n - 1) return null; let a = 0, v = 0; for (let j = i - n + 1; j <= i; j++) { a += mfv[j]; v += c[j].volume; } return v ? a / v : 0; });
  }
  function mom(x, n) { return x.map((v, i) => i < n ? null : v - x[i - n]); }
  function roc(x, n) { return x.map((v, i) => i < n || !x[i - n] ? null : 100 * (v - x[i - n]) / x[i - n]); }
  function bb(x, n, k) { const m = sma(x, n), s = stdev(x, n); return { mid: m, up: m.map((v, i) => v == null ? null : v + k * s[i]), lo: m.map((v, i) => v == null ? null : v - k * s[i]) }; }
  function keltner(c, n, k, an) { const m = ema(src(c, 'close'), n), a = atr(c, an); return { mid: m, up: m.map((v, i) => v == null || a[i] == null ? null : v + k * a[i]), lo: m.map((v, i) => v == null || a[i] == null ? null : v - k * a[i]) }; }
  function donchian(c, n) { const h = highest(c.map(b => b.high), n), l = lowest(c.map(b => b.low), n); return { up: h, lo: l, mid: h.map((v, i) => v == null ? null : (v + l[i]) / 2) }; }
  function envelope(x, n, pct, type) { const m = ma(type, x, n); return { mid: m, up: m.map(v => v == null ? null : v * (1 + pct / 100)), lo: m.map(v => v == null ? null : v * (1 - pct / 100)) }; }
  function vwap(c, reset) {   // reset: 'day' | 'session15' | 'none'
    let pv = 0, v = 0, key = null;
    return c.map(b => {
      const k = reset === 'day' ? Math.floor(b.time / 86400) : reset === 'session15' ? Math.floor(b.time / 900) : 0;
      if (k !== key) { pv = 0; v = 0; key = k; }
      const tp = (b.high + b.low + b.close) / 3; pv += tp * b.volume; v += b.volume; return v ? pv / v : tp;
    });
  }
  function supertrend(c, n, mult) {
    const a = atr(c, n), o = Array(c.length).fill(null), dir = Array(c.length).fill(null); let fu = null, fl = null, d = 1;
    for (let i = 0; i < c.length; i++) {
      if (a[i] == null) continue; const hl = (c[i].high + c[i].low) / 2, bu = hl + mult * a[i], bl = hl - mult * a[i];
      const pc = i ? c[i - 1].close : c[i].close;
      fu = fu == null || bu < fu || pc > fu ? bu : fu; fl = fl == null || bl > fl || pc < fl ? bl : fl;
      if (d === 1 && c[i].close < fl) d = -1; else if (d === -1 && c[i].close > fu) d = 1;
      o[i] = d === 1 ? fl : fu; dir[i] = d;
    }
    return { line: o, dir };
  }
  function psar(c, step, maxStep) {
    const o = Array(c.length).fill(null); if (c.length < 2) return o;
    let up = c[1].close >= c[0].close, sar = up ? c[0].low : c[0].high, ep = up ? c[1].high : c[1].low, af = step;
    for (let i = 1; i < c.length; i++) {
      sar = sar + af * (ep - sar);
      if (up) {
        sar = Math.min(sar, c[i - 1].low, i > 1 ? c[i - 2].low : c[i - 1].low);
        if (c[i].low < sar) { up = false; sar = ep; ep = c[i].low; af = step; }
        else if (c[i].high > ep) { ep = c[i].high; af = Math.min(af + step, maxStep); }
      } else {
        sar = Math.max(sar, c[i - 1].high, i > 1 ? c[i - 2].high : c[i - 1].high);
        if (c[i].high > sar) { up = true; sar = ep; ep = c[i].high; af = step; }
        else if (c[i].low < ep) { ep = c[i].low; af = Math.min(af + step, maxStep); }
      }
      o[i] = sar;
    }
    return o;
  }
  function ichimoku(c, t, k, s) {
    const mid = n => { const h = highest(c.map(b => b.high), n), l = lowest(c.map(b => b.low), n); return h.map((v, i) => v == null ? null : (v + l[i]) / 2); };
    const ten = mid(t), kij = mid(k), sb = mid(s);
    return { tenkan: ten, kijun: kij, spanA: ten.map((v, i) => v == null || kij[i] == null ? null : (v + kij[i]) / 2), spanB: sb, shift: k };
  }
  function heikin(c) {
    const o = []; c.forEach((b, i) => {
      const cl = (b.open + b.high + b.low + b.close) / 4, op = i ? (o[i - 1].open + o[i - 1].close) / 2 : (b.open + b.close) / 2;
      o.push({ time: b.time, open: op, high: Math.max(b.high, op, cl), low: Math.min(b.low, op, cl), close: cl, volume: b.volume });
    }); return o;
  }
  function aroon(c, n) {
    const up = [], dn = []; c.forEach((_, i) => {
      if (i < n) { up.push(null); dn.push(null); return; }
      let hi = -Infinity, hiI = 0, lo = Infinity, loI = 0;
      for (let j = i - n; j <= i; j++) { if (c[j].high >= hi) { hi = c[j].high; hiI = j; } if (c[j].low <= lo) { lo = c[j].low; loI = j; } }
      up.push(100 * (n - (i - hiI)) / n); dn.push(100 * (n - (i - loI)) / n);
    }); return { up, dn };
  }
  function zscore(x, n) { const m = sma(x, n), s = stdev(x, n); return x.map((v, i) => m[i] == null || !s[i] ? null : (v - m[i]) / s[i]); }

  root.IND = { src, sma, ema, rma, wma, hma, dema, tema, vwma, stdev, tr, atr, highest, lowest, ma, rsi, macd, stoch, stochRsi,
    cci, willr, adx, obv, mfi, cmf, mom, roc, bb, keltner, donchian, envelope, vwap, supertrend, psar, ichimoku, heikin, aroon, zscore };
})(typeof window !== 'undefined' ? window : globalThis);
