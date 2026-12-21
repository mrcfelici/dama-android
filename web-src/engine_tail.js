const DRAW_PLIES = 50;
const WIN = 100000;

// ---- hash delle posizioni (Zobrist, 53 bit) ----
const ZOB = {};
function zobTable(N) {
  if (ZOB[N]) return ZOB[N];
  let seed = 0x9e3779b9 ^ N;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; };
  const t = { a: new Uint32Array(N * N * 4), b: new Uint32Array(N * N * 4), sa: rnd(), sb: rnd() };
  for (let i = 0; i < t.a.length; i++) { t.a[i] = rnd(); t.b[i] = rnd(); }
  return (ZOB[N] = t);
}
const PIDX = { 1: 0, 2: 1, '-1': 2, '-2': 3 };
function hashOf(st) {
  if (st.h !== undefined) return st.h;
  const { N, b } = st, t = zobTable(N);
  let ha = 0, hb = 0;
  for (let i = 0; i < N * N; i++) if (b[i]) { const k = i * 4 + PIDX[b[i]]; ha ^= t.a[k]; hb ^= t.b[k]; }
  if (st.side < 0) { ha ^= t.sa; hb ^= t.sb; }
  return (st.h = (ha >>> 0) * 2097152 + (hb & 0x1fffff));
}

// ---- valutazione ----
function evaluate(st) {
  const { N, b, v } = st;
  const kv = v.flying ? 310 : (v.manCapKing ? 210 : 260);
  const back = [N - 1, 0]; // riga di partenza del Bianco e del Nero
  let s = 0, wn = 0, bn = 0, wk = 0, bk = 0;
  const mid = (N - 1) / 2;
  for (let i = 0; i < N * N; i++) {
    const p = b[i];
    if (!p) continue;
    const r = (i / N) | 0, c = i % N, side = p > 0 ? 1 : -1;
    let val;
    if (p === 2 || p === -2) {
      val = kv;
      if (side > 0) wk++; else bk++;
      // la dama al centro controlla più diagonali
      val += 6 - (Math.abs(r - mid) + Math.abs(c - mid)) * 0.8;
    } else {
      if (side > 0) wn++; else bn++;
      const adv = side > 0 ? (N - 1 - r) : r;
      val = 100 + adv * 5;
      if (adv === N - 2) val += 14;                       // a un passo dalla promozione
      if (r === back[side > 0 ? 0 : 1]) val += 8;         // difesa della riga di fondo
      if (v.orth) val += 3 - Math.abs(c - mid) * 0.6;
      else if (c > 0 && c < N - 1) val += 3 + (Math.abs(c - mid) < 2 ? 3 : 0);
    }
    s += side * val;
  }
  // in vantaggio conviene semplificare: bonus quando ci sono meno pezzi
  const total = wn + bn + wk + bk, diff = (wn + wk * 2) - (bn + bk * 2);
  if (diff) s += Math.sign(diff) * Math.max(0, (v.rows * N - total)) * 2;
  return s * st.side;
}

// ---- ricerca: alpha-beta con iterative deepening, tabella trasposizioni e history ----
let TT = new Map(), TT_KEY = null;
const HIST = new Map();
const EXACT = 0, LOWER = 1, UPPER = 2;

function search(st, opts) {
  const deadline = Date.now() + (opts.time || 1000);
  const maxDepth = opts.depth || 4;
  if (TT_KEY !== st.key || TT.size > 400000) { TT = new Map(); HIST.clear(); TT_KEY = st.key; }
  let nodes = 0, timeout = false;
  const line = (opts.rep || []).slice(-16); // posizioni già viste in partita

  function order(ms, bestIdx) {
    const sc = ms.map((m, i) => (i === bestIdx ? 1e9 : 0) + m.caps.length * 1000 + (HIST.get(m.from * 4096 + m.to) || 0));
    return ms.map((m, i) => i).sort((a, b) => sc[b] - sc[a]);
  }

  function negamax(s, depth, alpha, beta, ply) {
    if ((++nodes & 1023) === 0 && Date.now() > deadline) { timeout = true; return 0; }
    const key = hashOf(s);
    if (ply > 0 && line.includes(key)) return 0; // ripetizione: patta
    const ms = legalMoves(s);
    if (!ms.length) return -WIN + ply;
    if (s.quiet >= DRAW_PLIES) return 0;
    const capture = ms[0].caps.length > 0;
    if (depth <= 0 && !capture) return evaluate(s);
    if (depth <= -10) return evaluate(s);
    const e = TT.get(key);
    if (e && e.d >= depth && ply > 0) {
      if (e.f === EXACT) return e.s;
      if (e.f === LOWER && e.s > alpha) alpha = e.s;
      else if (e.f === UPPER && e.s < beta) beta = e.s;
      if (alpha >= beta) return e.s;
    }
    const a0 = alpha;
    let best = -Infinity, bestIdx = 0;
    const ext = ms.length === 1 && ply < 40 ? 1 : 0; // mossa forzata: non consuma profondità
    line.push(key);
    for (const i of order(ms, e ? e.m : -1)) {
      const m = ms[i];
      const sc = -negamax(applyMove(s, m), depth - 1 + ext, -beta, -alpha, ply + 1);
      if (timeout) { line.pop(); return 0; }
      if (sc > best) { best = sc; bestIdx = i; }
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) {
        if (!m.caps.length) { const hk = m.from * 4096 + m.to; HIST.set(hk, (HIST.get(hk) || 0) + depth * depth); }
        break;
      }
    }
    line.pop();
    if (depth > 0) TT.set(key, { d: depth, s: best, f: best <= a0 ? UPPER : best >= beta ? LOWER : EXACT, m: bestIdx });
    return best;
  }

  let root = legalMoves(st);
  if (!root.length) return null;
  if (root.length === 1) return root[0];
  let bestMove = root[(Math.random() * root.length) | 0], bestScore = 0;
  line.push(hashOf(st));
  for (let d = 1; d <= maxDepth; d++) {
    let bestSc = -Infinity, cand = null;
    const scored = [];
    for (const m of root) {
      // con il "rumore" (livelli facili) servono punteggi esatti per tutte le mosse
      const alpha = opts.noise ? -Infinity : bestSc;
      let sc = -negamax(applyMove(st, m), d - 1, -Infinity, -alpha, 1);
      if (timeout) break;
      if (opts.noise) sc += Math.random() * opts.noise;
      scored.push([sc, m]);
      if (sc > bestSc) { bestSc = sc; cand = m; }
    }
    if (timeout && !cand) break;
    if (cand) { bestMove = cand; bestScore = bestSc; }
    if (timeout) break;
    scored.sort((a, b) => b[0] - a[0]);
    root = scored.map(x => x[1]);
    if (Math.abs(bestSc) > WIN - 1000) break;
  }
  line.pop();
  search.lastScore = bestScore;
  return bestMove;
}

function sameMove(a, b) {
  return a.from === b.from && a.path.join() === b.path.join() && a.caps.join() === b.caps.join();
}

if (typeof module !== 'undefined') module.exports = { VARIANTS, newGame, legalMoves, applyMove, search, evaluate, hashOf, sameMove };
