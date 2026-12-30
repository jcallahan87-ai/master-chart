/* SIM DESK engine - fake money only. No network code in here, so it can be tested on its own. */
(function (root) {
'use strict';
// fee = all-in dollars per contract per side. est:true = my estimate (editable in Settings), otherwise from NinjaTrader's published rates.
const F = (sym, name, feed, mult, tick, fee, day, init, group, x) => Object.assign({ sym, name, feed, mult, tick, fee, day, init, group, kind: 'fut', step: 1 }, x);
const INSTRUMENTS = [
  F('NES', 'E-nano S&P 500', 'xyz:SP500', 0.5, 0.5, 0.44, 10, 285, 'Futures: smallest', { nano: 1, est: 1 }),
  F('NNQ', 'E-nano Nasdaq-100', 'xyz:XYZ100', 0.2, 0.5, 0.44, 20, 467, 'Futures: smallest', { nano: 1, est: 1 }),
  F('1OZ', '1-Ounce Gold', 'xyz:GOLD', 1, 0.25, 0.75, 50, 247.5, 'Futures: smallest', { est: 1 }),
  F('BIT', 'Nano Bitcoin', 'BTC', 0.01, 5, 0.45, 25, 379.5, 'Futures: smallest', { est: 1, h24: 1 }),
  F('ET', 'Nano Ether', 'ETH', 0.1, 0.5, 0.45, 25, 162.8, 'Futures: smallest', { est: 1, h24: 1 }),
  F('MES', 'Micro S&P 500', 'xyz:SP500', 5, 0.25, 0.94, 50, 2863.17, 'Futures: micro'),
  F('MNQ', 'Micro Nasdaq-100', 'xyz:XYZ100', 2, 0.25, 0.94, 100, 4647.32, 'Futures: micro', { est: 1 }),
  F('MGC', 'Micro Gold', 'xyz:GOLD', 10, 0.1, 1.09, 200, 2472.8, 'Futures: micro', { est: 1 }),
  F('SIL', 'Micro Silver', 'xyz:SILVER', 1000, 0.005, 1.59, 1000, 7370, 'Futures: micro', { est: 1 }),
  F('MCL', 'Micro Crude Oil', 'xyz:CL', 100, 0.01, 1.09, 100, 884.53, 'Futures: micro', { est: 1 }),
  F('ES', 'E-mini S&P 500', 'xyz:SP500', 50, 0.25, 2.57, 500, 28631.65, 'Futures: full size'),
  F('NQ', 'E-mini Nasdaq-100', 'xyz:XYZ100', 20, 0.25, 2.57, 1000, 46473.17, 'Futures: full size', { est: 1 }),
  F('GC', 'Gold', 'xyz:GOLD', 100, 0.1, 2.8, 2000, 24630.1, 'Futures: full size', { est: 1 }),
  F('CL', 'Crude Oil', 'xyz:CL', 1000, 0.01, 2.7, 1000, 8823.2, 'Futures: full size', { est: 1 })
];
const spot = (sym, name, feed, kind) => ({ sym, name, feed, kind, mult: 1, tick: 0, step: kind === 'stock' ? 0.01 : 0, feePct: kind === 'stock' ? 0 : 0.1, group: kind === 'stock' ? 'Stocks' : 'Crypto coins' });
for (const c of ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'ZEC', 'NEAR', 'HYPE', 'ADA', 'SUI', 'LINK']) INSTRUMENTS.push(spot(c, c, c, 'crypto'));
for (const c of ['NVDA', 'TSLA', 'AAPL', 'GOOGL', 'META', 'COIN', 'MSTR', 'MU', 'INTC', 'NFLX']) INSTRUMENTS.push(spot(c, c, 'xyz:' + c, 'stock'));

const DEFAULTS = { start: 300, slip: 1, hours: true, lossOn: true, loss: 15, fees: {}, goal: 50 };
const r2 = x => Math.round((x + Number.EPSILON * Math.sign(x)) * 100) / 100, r8 = x => Math.round(x * 1e8) / 1e8;
const sgn = s => s === 'buy' ? 1 : -1;

const fmtCT = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour12: false, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
let ctKey = -1, ctVal = null;
function ct(ts) {                                   // Central time parts, cached per minute
  const k = Math.floor(ts / 60000); if (k === ctKey) return ctVal;
  const p = {}; for (const x of fmtCT.formatToParts(new Date(k * 60000))) p[x.type] = x.value;
  ctKey = k; return ctVal = { dow: DOW[p.weekday], min: (+p.hour % 24) * 60 + +p.minute, y: +p.year, m: +p.month, d: +p.day };
}
function dayKey(ts) {                               // trading day starts 5:00 PM Central
  const c = ct(ts), d = new Date(Date.UTC(c.y, c.m - 1, c.d + (c.min >= 1020 ? 1 : 0))); return d.toISOString().slice(0, 10);
}

class Sim {
  constructor(state, settings) {
    this.set = Object.assign({}, DEFAULTS, settings || {}); this.set.fees = Object.assign({}, this.set.fees);
    this.inst = {}; for (const i of INSTRUMENTS) this.inst[i.sym] = i;
    this.q = {}; this.log = () => {};
    this.s = state || this.fresh();
    for (const i of this.s.custom || []) this.inst[i.sym] = i;
  }
  fresh() { return { v: 1, start: this.set.start, cash: this.set.start, id: 1, pos: {}, orders: [], trades: [], day: null, liq: 0, seen: 0, custom: [], dead: false }; }
  reset() { const c = this.s.custom; this.s = this.fresh(); this.s.custom = c; }
  addCustom(feed) {
    feed = feed.trim(); if (!/^[A-Za-z0-9:_-]{1,30}$/.test(feed)) return null;
    const dx = feed.indexOf(':'), f = dx > 0 ? feed.slice(0, dx).toLowerCase() + ':' + feed.slice(dx + 1).toUpperCase() : feed.toUpperCase();
    const sym = f.includes(':') ? f.split(':')[1] : f, have = Object.values(this.inst).find(i => i.kind !== 'fut' && i.feed === f);
    if (have) return have;
    const name = this.inst[sym] ? f : sym, i = spot(name, name, f, f.includes(':') ? 'stock' : 'crypto'); i.group = 'Added by you'; if (f.includes(':')) i.h24 = 1;
    this.inst[name] = i; this.s.custom.push(i); return i;
  }
  // ---------- prices ----------
  tick(i) { const p = this.q[i.sym] ? this.q[i.sym].mid : 0; return i.tick || (p > 0 ? Math.pow(10, Math.max(-8, Math.floor(Math.log10(p)) - 4)) : 0.01); }
  snap(i, p) { const t = this.tick(i); return r8(Math.round(p / t) * t); }
  fee(i, qty, px) { const o = this.set.fees[i.sym]; return i.kind === 'fut' ? (o != null ? o : i.fee) * qty : (o != null ? o : i.feePct) / 100 * qty * px; }
  open(i, ts) {
    if (!this.set.hours || i.kind === 'crypto' || i.h24) return true;
    const c = ct(ts);
    if (i.kind === 'stock') return c.dow > 0 && c.dow < 6 && c.min >= 510 && c.min < 900;
    if (c.dow === 6) return false; if (c.dow === 0) return c.min >= 1020; if (c.dow === 5) return c.min < 960;
    return c.min < 960 || c.min >= 1020;
  }
  overnight(ts) { const c = ct(ts); return c.min >= 945 && c.min < 1020; }
  margin(i, qty, px, ts) { qty = Math.abs(qty); return i.kind === 'fut' ? qty * (this.overnight(ts) ? i.init : i.day) : qty * px; }
  unreal(sym) { const p = this.s.pos[sym], q = this.q[sym]; if (!p) return 0; if (!q) return p.lastU || 0; const i = this.inst[sym]; return (p.qty > 0 ? q.bid - p.avg : q.ask - p.avg) * p.qty * i.mult; }
  equity() { let e = this.s.cash; for (const k in this.s.pos) e += this.unreal(k); return e; }
  used(ts) { let m = 0; for (const k in this.s.pos) { const p = this.s.pos[k]; m += this.margin(this.inst[k], p.qty, p.avg, ts); } return m; }
  dayPnl() { return this.s.day ? this.equity() - this.s.day.start : 0; }

  quote(sym, bid, ask, ts) {
    const i = this.inst[sym]; if (!i || !(bid > 0) || !(ask > 0) || ask < bid) return;
    const mid = (bid + ask) / 2;
    if (i.kind === 'fut') { bid = r8(Math.floor(mid / i.tick + 1e-9) * i.tick); ask = r8(bid + i.tick); }   // futures: one-tick spread like the real contract
    this.q[sym] = { bid, ask, mid, ts }; this.s.seen = Math.max(this.s.seen, ts);
    this.roll(ts);
    const p = this.s.pos[sym];
    if (p) { const u = this.unreal(sym); p.lastU = u; p.mfe = Math.max(p.mfe, u); p.mae = Math.min(p.mae, u); }
    if (this.open(i, ts)) this.work(i, ts);
    this.risk(ts);
  }
  roll(ts) {
    const k = dayKey(ts);
    if (!this.s.day || k > this.s.day.key) this.s.day = { key: k, start: this.equity(), locked: false };
  }
  // ---------- orders ----------
  place(o, ts) {
    const i = this.inst[o.sym], q = this.q[o.sym], no = why => ({ ok: false, why });
    if (!i) return no('Pick a market first.');
    if (this.s.dead) return no('This account is blown. Reset it to start again.');
    this.roll(ts);
    const p = this.s.pos[o.sym], have = p ? p.qty : 0, dir = sgn(o.side), qty = r8(+o.qty);
    if (!(qty > 0) || !isFinite(qty)) return no('Type how many you want to trade.');
    if (i.step === 1 && qty % 1) return no('Futures trade in whole contracts.');
    if (!q || ts - q.ts > 20000) return no('No live price right now, so the order was not sent.');
    const closing = have * dir < 0 ? Math.min(qty, Math.abs(have)) : 0, opening = r8(qty - closing);
    if (this.s.day.locked && opening > 0) return no('Daily loss limit hit. You are done until 5:00 PM Central.');
    let price = null;
    if (o.type !== 'market') {
      price = this.snap(i, +o.price); if (!(price > 0)) return no('Type a price for this order.');
      if (o.type === 'stop' && (dir > 0 ? price <= q.ask : price >= q.bid)) return no(dir > 0 ? 'A buy stop has to be above the current price.' : 'A sell stop has to be below the current price.');
    } else if (!this.open(i, ts)) return no('This market is closed right now. (Settings can turn real hours off.)');
    if (opening > 0) { const w = this.short(i, opening, closing, price || q.mid, ts); if (w) return no(w); }
    const ord = { id: this.s.id++, sym: o.sym, side: o.side, type: o.type, qty, price, ts, br: o.br || null };
    if (o.type === 'market') { this.exec(ord, dir > 0 ? q.ask : q.bid, ts, true); return { ok: true, filled: true }; }
    this.s.orders.push(ord); if (this.open(i, ts)) this.work(i, ts);
    this.risk(ts); return { ok: true, id: ord.id };
  }
  short(i, opening, closing, px, ts) {              // not enough money? says why
    const p = this.s.pos[i.sym], freed = p && closing ? this.margin(i, closing, p.avg, ts) : 0;
    const need = this.margin(i, opening, px, ts) + this.fee(i, opening, px), room = this.equity() - this.used(ts) + freed;
    return need > room + 1e-6 ? `Not enough money. This needs $${need.toFixed(2)} and you have $${Math.max(0, room).toFixed(2)} free.` : null;
  }
  cancel(id) { this.s.orders = this.s.orders.filter(o => o.id !== id); }
  cancelAll(sym) { this.s.orders = this.s.orders.filter(o => sym && o.sym !== sym); }
  move(id, price, ts) {
    const o = this.s.orders.find(x => x.id === id); if (!o) return { ok: false, why: 'That order is gone.' };
    const i = this.inst[o.sym], q = this.q[o.sym]; price = this.snap(i, price);
    if (!(price > 0) || !q) return { ok: false, why: 'No live price right now.' };
    if (o.type === 'stop' && (o.side === 'buy' ? price <= q.ask : price >= q.bid)) return { ok: false, why: 'That stop would be on the wrong side of the price.' };
    o.price = price; if (this.open(i, ts)) this.work(i, ts); return { ok: true };
  }
  flatten(sym, ts, why) {
    const p = this.s.pos[sym], q = this.q[sym], i = this.inst[sym]; this.cancelAll(sym); if (!p) return { ok: true };
    if (!q || (ts - q.ts > 20000 && !why)) return { ok: false, why: 'No live price right now, so it could not close.' };
    if (!why && !this.open(i, ts)) return { ok: false, why: 'This market is closed right now.' };
    this.exec({ sym, side: p.qty > 0 ? 'sell' : 'buy', type: 'market', qty: Math.abs(p.qty), why }, p.qty > 0 ? q.bid : q.ask, ts, true); return { ok: true };
  }
  work(i, ts) {                                      // check resting orders: stops first, so a tie never flatters you
    const list = this.s.orders.filter(o => o.sym === i.sym).sort((a, b) => (a.type === 'stop' ? 0 : 1) - (b.type === 'stop' ? 0 : 1));
    for (const o of list) {
      if (!this.s.orders.includes(o)) continue;
      const q = this.q[i.sym], buy = o.side === 'buy';
      if (o.type === 'limit' && (buy ? q.ask <= o.price : q.bid >= o.price)) this.exec(o, buy ? (o.ts === ts ? q.ask : o.price) : (o.ts === ts ? q.bid : o.price), ts, false);
      else if (o.type === 'stop' && (buy ? q.ask >= o.price : q.bid <= o.price)) this.exec(o, buy ? q.ask : q.bid, ts, true);
    }
  }
  exec(o, px, ts, slips) {
    const i = this.inst[o.sym], dir = sgn(o.side); this.cancel(o.id);
    let p = this.s.pos[o.sym]; const have = p ? p.qty : 0; let qty = o.qty;
    if (o.ro) { if (have * dir >= 0) return; qty = Math.min(qty, Math.abs(have)); }
    if (slips) px = Math.max(this.tick(i), r8(px + dir * this.set.slip * this.tick(i)));
    const closing = have * dir < 0 ? Math.min(qty, Math.abs(have)) : 0, opening = r8(qty - closing);
    if (opening > 0 && o.type !== 'market') {
      const w = this.s.day.locked ? 'daily loss limit hit' : this.short(i, opening, closing, px, ts);
      if (w) { this.log('bad', `${o.sym} order cancelled: ${w}`); return; }
    }
    if (closing > 0) {
      const g = (px - p.avg) * Math.sign(have) * closing * i.mult, f = this.fee(i, closing, px);
      this.s.cash += g - f; p.gross += g; p.fees += f; p.outQ = r8(p.outQ + closing); p.outV += closing * px; p.qty = r8(have + dir * closing);
      p.why = o.why || (o.ro ? (o.type === 'stop' ? 'Stop' : 'Target') : 'You closed');
      this.log(g - f >= 0 ? 'good' : 'bad', `${p.why}: ${o.side} ${closing} ${o.sym} at ${px}`);
      if (Math.abs(p.qty) < 1e-9) {
        this.s.trades.push({ sym: o.sym, side: have > 0 ? 'long' : 'short', qty: p.inQ, in: r8(p.inV / p.inQ), out: r8(p.outV / p.outQ), t0: p.t0, t1: ts, gross: r2(p.gross), fees: r2(p.fees), net: r2(p.gross - p.fees), mfe: r2(p.mfe), mae: r2(p.mae), risk: p.risk, why: p.why, eq: r2(this.s.cash), note: '' });
        delete this.s.pos[o.sym]; p = null; this.s.orders = this.s.orders.filter(x => !(x.sym === o.sym && x.ro));
      }
    }
    if (o.oco) this.s.orders = this.s.orders.filter(x => x.oco !== o.oco);
    if (opening > 0) {
      const f = this.fee(i, opening, px); this.s.cash -= f;
      if (!p) p = this.s.pos[o.sym] = { qty: 0, avg: 0, gross: 0, fees: 0, inQ: 0, inV: 0, outQ: 0, outV: 0, mfe: 0, mae: 0, t0: ts, risk: null };
      const a = Math.abs(p.qty); p.avg = r8((p.avg * a + px * opening) / (a + opening)); p.qty = r8(p.qty + dir * opening); p.inQ = r8(p.inQ + opening); p.inV += px * opening; p.fees += f;
      this.log('info', `Filled: ${o.side} ${opening} ${o.sym} at ${px}`);
      const b = o.br; if (b && (b.sl > 0 || b.tp > 0)) {
        const t = this.tick(i), oco = this.s.id++, ex = dir > 0 ? 'sell' : 'buy';
        const add = (type, price) => { if (price > 0) this.s.orders.push({ id: this.s.id++, sym: o.sym, side: ex, type, qty: opening, price: this.snap(i, price), ts: ts - 1, ro: true, oco }); };
        if (b.sl > 0) { add('stop', px - dir * b.sl * t); p.risk = r2((p.risk || 0) + b.sl * t * opening * i.mult); }
        if (b.tp > 0) add('limit', px + dir * b.tp * t);
      }
    }
    const left = this.s.pos[o.sym]; if (left) for (const x of this.s.orders) if (x.sym === o.sym && x.ro) x.qty = Math.min(x.qty, Math.abs(left.qty));
  }
  // ---------- broker rules ----------
  risk(ts) {
    const futs = () => Object.keys(this.s.pos).filter(k => this.inst[k].kind === 'fut' && this.q[k] && this.open(this.inst[k], ts));
    const f = futs();
    if (f.length) {
      let need = 0; for (const k of f) need += this.margin(this.inst[k], this.s.pos[k].qty, 0, ts);
      if (this.equity() < need) {
        const nano = f.every(k => this.inst[k].nano), fee = nano ? 10 : this.s.liq ? 50 : 25; this.s.liq++;
        const why = this.overnight(ts) ? 'Closed by broker (3:45 PM cutoff)' : 'Closed by broker (margin)';
        for (const k of f) this.flatten(k, ts, why);
        this.s.cash -= fee; const t = this.s.trades[this.s.trades.length - 1]; if (t) { t.fees = r2(t.fees + fee); t.net = r2(t.net - fee); t.eq = r2(this.s.cash); }
        this.log('bad', `${why}. A real broker charges a $${fee} fee for this.`);
      }
    }
    if (this.set.lossOn && this.set.loss > 0 && this.s.day && !this.s.day.locked && this.dayPnl() <= -this.set.loss + 1e-9) {
      this.s.day.locked = true; for (const k of Object.keys(this.s.pos)) if (this.q[k]) this.flatten(k, ts, 'Daily loss limit');
      this.s.orders = this.s.orders.filter(o => o.ro); this.log('bad', `Daily loss limit hit ($${this.set.loss}). Done until 5:00 PM Central.`);
    }
    if (!this.s.dead && !Object.keys(this.s.pos).length && this.s.cash < 5) { this.s.dead = true; this.cancelAll(); this.log('bad', 'Account blown. Write down why, then reset.'); }
  }
  // ---------- page was closed: walk the missed 1-minute candles the pessimistic way ----------
  replay(sym, c) {                                  // c = {t,o,h,l,c}
    const i = this.inst[sym]; if (!this.open(i, c.t)) return;
    const p = this.s.pos[sym], up = p && p.qty < 0, path = up ? [c.o, c.h, c.l, c.c] : [c.o, c.l, c.h, c.c];
    let prev = path[0]; this.quote(sym, prev, prev, c.t);
    for (const next of path.slice(1)) {
      const lv = this.s.orders.filter(o => o.sym === sym && o.price > Math.min(prev, next) && o.price < Math.max(prev, next)).map(o => o.price).sort((a, b) => next > prev ? a - b : b - a);
      for (const x of lv.concat(next)) this.quote(sym, x, x, c.t);
      prev = next;
    }
  }
  stats() {
    const t = this.s.trades, w = t.filter(x => x.net > 0), l = t.filter(x => x.net <= 0), S = (a, k) => a.reduce((s, x) => s + x[k], 0);
    let peak = this.s.start, dd = 0; for (const x of t) { peak = Math.max(peak, x.eq); dd = Math.max(dd, peak - x.eq); }
    return { n: t.length, win: t.length ? w.length / t.length : 0, net: r2(S(t, 'net')), gross: r2(S(t, 'gross')), fees: r2(S(t, 'fees')), avgW: w.length ? S(w, 'net') / w.length : 0, avgL: l.length ? S(l, 'net') / l.length : 0,
      pf: l.length && S(l, 'net') < 0 ? S(w, 'net') / -S(l, 'net') : null, exp: t.length ? S(t, 'net') / t.length : 0, dd: r2(dd), stops: t.filter(x => x.risk > 0).length };
  }
}
const api = { Sim, INSTRUMENTS, DEFAULTS, ct, dayKey };
if (typeof module !== 'undefined') module.exports = api; else root.SimDesk = api;
})(this);
