const VARIANTS = {
  italiana: { name: 'Italiana', size: 8, rows: 3, flying: false, manBack: false, manCapKing: false, rule: 'italian', first: 1, alt: true,
    desc: 'Scacchiera 8×8, 12 pezzi a testa, muove il Bianco. Le pedine mangiano solo in avanti e non possono mangiare la dama. La dama si muove di una casella. La presa è obbligatoria con precedenza: più pezzi, poi presa con la dama, poi più dame catturate, poi la dama incontrata per prima.' },
  inglese: { name: 'Inglese / Americana (Checkers)', size: 8, rows: 3, flying: false, manBack: false, manCapKing: true, rule: 'free', first: -1,
    desc: 'Scacchiera 8×8, 12 pezzi a testa, muove il Nero. Le pedine mangiano solo in avanti (anche la dama). La dama si muove di una casella in tutte le direzioni. Presa obbligatoria, ma libera scelta tra le prese disponibili.' },
  internazionale: { name: 'Internazionale (10×10)', size: 10, rows: 4, flying: true, manBack: true, manCapKing: true, rule: 'max', first: 1,
    desc: 'Scacchiera 10×10, 20 pezzi a testa, muove il Bianco. Dama volante (si muove di quante caselle vuole). Le pedine mangiano anche all\'indietro. Obbligo di presa maggiore. La pedina diventa dama solo se termina la mossa sull\'ultima riga.' },
  russa: { name: 'Russa', size: 8, rows: 3, flying: true, manBack: true, manCapKing: true, rule: 'free', promoteMid: true, first: 1,
    desc: 'Scacchiera 8×8, muove il Bianco. Dama volante, le pedine mangiano anche all\'indietro. Libera scelta tra le prese. Se una pedina raggiunge l\'ultima riga durante una presa diventa subito dama e continua a mangiare come dama.' },
  brasiliana: { name: 'Brasiliana', size: 8, rows: 3, flying: true, manBack: true, manCapKing: true, rule: 'max', first: 1,
    desc: 'Le regole della Internazionale su scacchiera 8×8: dama volante, pedine che mangiano all\'indietro, obbligo di presa maggiore.' },
  pool: { name: 'Pool (americana)', size: 8, rows: 3, flying: true, manBack: true, manCapKing: true, rule: 'free', first: -1,
    desc: 'Scacchiera 8×8, muove il Nero. Dama volante, le pedine mangiano anche all\'indietro. Presa obbligatoria con libera scelta.' },
  ceca: { name: 'Ceca', size: 8, rows: 3, flying: true, manBack: false, manCapKing: true, rule: 'kingPriority', first: 1,
    desc: 'Scacchiera 8×8, muove il Bianco. Dama volante, le pedine mangiano solo in avanti. Se possono mangiare sia la dama sia una pedina, è obbligatorio mangiare con la dama.' },
  canadese: { name: 'Canadese (12×12)', size: 12, rows: 5, flying: true, manBack: true, manCapKing: true, rule: 'max', first: 1,
    desc: 'Scacchiera 12×12, 30 pezzi a testa. Regole della Internazionale: dama volante, pedine che mangiano all\'indietro, obbligo di presa maggiore.' },
  turca: { name: 'Turca', size: 8, rows: 2, flying: true, manBack: false, manCapKing: true, rule: 'max', orth: true, immediate: true, first: 1,
    desc: 'Si gioca su tutte le 64 caselle, 16 pezzi a testa. Movimento orizzontale e verticale: le pedine vanno avanti o di lato, la dama è volante. Obbligo di presa maggiore; i pezzi catturati si tolgono subito e durante la presa è vietato invertire la direzione di 180°.' }
};

const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];

function playable(v, r, c) {
  if (v.orth) return true;
  return v.alt ? (r + c) % 2 === 0 : (r + c) % 2 === 1;
}

function newGame(key) {
  const v = VARIANTS[key], N = v.size, b = new Int8Array(N * N);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (!playable(v, r, c)) continue;
    if (v.orth) {
      if (r === 1 || r === 2) b[r * N + c] = -1;
      if (r === N - 2 || r === N - 3) b[r * N + c] = 1;
    } else {
      if (r < v.rows) b[r * N + c] = -1;
      if (r >= N - v.rows) b[r * N + c] = 1;
    }
  }
  return { key, v, N, b, side: v.first, quiet: 0 };
}

function dirsFor(v, piece, capture) {
  const king = Math.abs(piece) === 2, f = piece > 0 ? -1 : 1;
  if (v.orth) return king ? ORTH : [[f, 0], [0, -1], [0, 1]];
  if (king) return DIAG;
  if (capture && v.manBack) return DIAG;
  return [[f, -1], [f, 1]];
}

// controllo veloce: il pezzo ha almeno una presa al primo salto?
function canCapture(v, N, b, from) {
  const p = b[from], s = Math.sign(p), king = Math.abs(p) === 2;
  const r0 = (from / N) | 0, c0 = from % N;
  for (const [dr, dc] of dirsFor(v, p, true)) {
    let r = r0 + dr, c = c0 + dc;
    if (king && v.flying) while (r >= 0 && c >= 0 && r < N && c < N && b[r * N + c] === 0) { r += dr; c += dc; }
    if (r < 0 || c < 0 || r >= N || c >= N) continue;
    const t = b[r * N + c];
    if (t === 0 || Math.sign(t) === s) continue;
    if (!king && !v.manCapKing && Math.abs(t) === 2) continue;
    const lr = r + dr, lc = c + dc;
    if (lr >= 0 && lc >= 0 && lr < N && lc < N && b[lr * N + lc] === 0) return true;
  }
  return false;
}

function capturesFrom(v, N, b0, from) {
  const piece = b0[from], s = Math.sign(piece);
  const inb = (r, c) => r >= 0 && c >= 0 && r < N && c < N;
  if (!canCapture(v, N, b0, from)) return [];
  const start = b0.slice(); start[from] = 0;
  const lastRow = s === 1 ? 0 : N - 1;
  function rec(pos, isKing, caps, capK, path, lastDir, board) {
    const out = [];
    const pc = isKing ? 2 * s : s;
    const r0 = (pos / N) | 0, c0 = pos % N;
    for (const [dr, dc] of dirsFor(v, pc, true)) {
      if (v.orth && lastDir && dr === -lastDir[0] && dc === -lastDir[1]) continue;
      let r = r0 + dr, c = c0 + dc;
      if (isKing && v.flying) while (inb(r, c) && board[r * N + c] === 0) { r += dr; c += dc; }
      if (!inb(r, c)) continue;
      const ci = r * N + c, t = board[ci];
      if (t === 0 || Math.sign(t) === s || caps.includes(ci)) continue;
      if (!isKing && !v.manCapKing && Math.abs(t) === 2) continue;
      const lands = [];
      let lr = r + dr, lc = c + dc;
      while (inb(lr, lc) && board[lr * N + lc] === 0) {
        lands.push(lr * N + lc);
        if (!(isKing && v.flying)) break;
        lr += dr; lc += dc;
      }
      if (!lands.length) continue;
      let nb = board;
      if (v.immediate) { nb = board.slice(); nb[ci] = 0; }
      const branches = [];
      for (const L of lands) {
        let nk = isKing;
        if (!isKing && v.promoteMid && ((L / N) | 0) === lastRow) nk = true;
        branches.push(rec(L, nk, caps.concat(ci), capK.concat(Math.abs(t) === 2), path.concat(L), [dr, dc], nb));
      }
      const conts = branches.filter(br => br.some(q => q.caps.length > caps.length + 1));
      for (const br of (conts.length ? conts : branches)) for (const q of br) out.push(q);
    }
    if (!out.length && caps.length)
      out.push({ from, to: pos, path, caps, capK, byKing: Math.abs(piece) === 2, promo: isKing && Math.abs(piece) === 1 });
    return out;
  }
  return rec(from, Math.abs(piece) === 2, [], [], [], null, start);
}

function cmpItalian(a, b) {
  if (a.caps.length !== b.caps.length) return a.caps.length - b.caps.length;
  if (a.byKing !== b.byKing) return a.byKing ? 1 : -1;
  const ka = a.capK.filter(Boolean).length, kb = b.capK.filter(Boolean).length;
  if (ka !== kb) return ka - kb;
  const fa = a.capK.indexOf(true), fb = b.capK.indexOf(true);
  const sa = fa < 0 ? -99 : -fa, sb = fb < 0 ? -99 : -fb;
  return sa - sb;
}

function legalMoves(st) {
  const { v, N, b, side } = st;
  let caps = [];
  for (let i = 0; i < N * N; i++) if (b[i] && Math.sign(b[i]) === side) {
    const cs = capturesFrom(v, N, b, i);
    for (const m of cs) caps.push(m);
  }
  if (caps.length) {
    if (v.rule === 'max') {
      const mx = Math.max(...caps.map(m => m.caps.length));
      caps = caps.filter(m => m.caps.length === mx);
    } else if (v.rule === 'italian') {
      let best = caps[0];
      for (const m of caps) if (cmpItalian(m, best) > 0) best = m;
      caps = caps.filter(m => cmpItalian(m, best) === 0);
    } else if (v.rule === 'kingPriority') {
      if (caps.some(m => m.byKing)) caps = caps.filter(m => m.byKing);
    }
    return caps;
  }
  const moves = [];
  const inb = (r, c) => r >= 0 && c >= 0 && r < N && c < N;
  for (let i = 0; i < N * N; i++) {
    const p = b[i];
    if (!p || Math.sign(p) !== side) continue;
    const r0 = (i / N) | 0, c0 = i % N, king = Math.abs(p) === 2;
    for (const [dr, dc] of dirsFor(v, p, false)) {
      let r = r0 + dr, c = c0 + dc;
      while (inb(r, c) && b[r * N + c] === 0) {
        moves.push({ from: i, to: r * N + c, path: [r * N + c], caps: [], capK: [], byKing: king });
        if (!(king && v.flying)) break;
        r += dr; c += dc;
      }
    }
  }
  return moves;
}

function applyMove(st, m) {
  const { N } = st, b = st.b.slice();
  let p = b[m.from];
  const wasMan = Math.abs(p) === 1;
  b[m.from] = 0;
  for (const c of m.caps) b[c] = 0;
  const row = (m.to / N) | 0;
  if (wasMan && (m.promo || row === (p > 0 ? 0 : N - 1))) p *= 2;
  b[m.to] = p;
  return { key: st.key, v: st.v, N, b, side: -st.side, quiet: (m.caps.length || wasMan) ? 0 : st.quiet + 1 };
}

