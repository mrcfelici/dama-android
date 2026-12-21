const $ = id => document.getElementById(id);
const DIFF = [
  { name: 'Facile', depth: 2, time: 300, noise: 90 },
  { name: 'Medio', depth: 4, time: 600, noise: 20 },
  { name: 'Difficile', depth: 8, time: 1300 },
  { name: 'Esperto', depth: 30, time: 2600 }
];
let cfg = { variant: 'italiana', mode: 'cpu', color: 1, diff: 1, hints: true, rotate: false };
try { Object.assign(cfg, JSON.parse(localStorage.getItem('dama-cfg') || '{}')); } catch (e) {}
if (!VARIANTS[cfg.variant]) cfg.variant = 'italiana';

// game: impostazioni della partita in corso (restano fisse finché non se ne inizia una nuova)
let game, st, legal, history, sel = null, prefix = [], last = null, over = null;
let thinking = false, animating = false, promoAt = -1, token = 0, hint = null;

function saveCfg() { try { localStorage.setItem('dama-cfg', JSON.stringify(cfg)); } catch (e) {} }
function saveGame() {
  try { localStorage.setItem('dama-game', JSON.stringify({ game, moves: history.map(h => h.idx), over })); } catch (e) {}
}
const sideName = s => s === 1 ? 'Bianco' : 'Nero';
const isCpu = () => game.mode === 'cpu';
const humanTurn = () => !isCpu() || st.side === game.human;

// ---- motore del computer in un worker, per non bloccare lo schermo ----
let worker = null, wseq = 0;
const wwait = new Map();
try {
  const src = $('engine').textContent + `
onmessage = e => {
  const d = e.data, v = VARIANTS[d.key];
  const s = { key: d.key, v, N: v.size, b: Int8Array.from(d.b), side: d.side, quiet: d.quiet };
  const m = search(s, d.opts);
  const ms = legalMoves(s);
  postMessage({ id: d.id, idx: m ? ms.findIndex(x => sameMove(x, m)) : -1, score: search.lastScore || 0 });
};`;
  worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  worker.onmessage = e => { const f = wwait.get(e.data.id); if (f) { wwait.delete(e.data.id); f(e.data); } };
  worker.onerror = () => { worker = null; };
} catch (e) { worker = null; }
console.log('dama: worker ' + (worker ? 'attivo' : 'non disponibile'));

function think(s, opts) {
  opts = Object.assign({ rep: repKeys() }, opts);
  return new Promise(res => {
    const local = () => setTimeout(() => {
      const m = search(s, opts);
      res({ move: m ? legalMoves(s).find(x => sameMove(x, m)) || m : null, score: search.lastScore || 0 });
    }, 30);
    if (!worker) return local();
    const id = ++wseq, ms = legalMoves(s);
    const timer = setTimeout(() => { if (wwait.has(id)) { wwait.delete(id); worker = null; local(); } }, opts.time + 4000);
    wwait.set(id, d => { clearTimeout(timer); res({ move: d.idx >= 0 ? ms[d.idx] : null, score: d.score }); });
    worker.postMessage({ id, key: s.key, b: Array.from(s.b), side: s.side, quiet: s.quiet, opts });
  });
}
const repKeys = () => history.map(h => hashOf(h.st)).concat(hashOf(st));

// ---- partita ----
function start(saved) {
  token++; animating = false; thinking = false; hint = null;
  if (saved) game = saved.game;
  else game = { variant: cfg.variant, mode: cfg.mode, diff: cfg.diff, human: cfg.color === 0 ? (Math.random() < .5 ? 1 : -1) : cfg.color };
  st = newGame(game.variant);
  history = []; sel = null; prefix = []; last = null; over = null;
  if (saved) {
    for (const idx of saved.moves) {
      const ms = legalMoves(st);
      if (!ms[idx]) break;
      history.push({ st, last, idx });
      st = applyMove(st, ms[idx]); last = ms[idx];
    }
    over = saved.over || null;
  }
  closeAll();
  refresh(!!saved);
}
function refresh(resumed) {
  legal = legalMoves(st);
  if (!over) {
    if (!legal.length) over = { winner: -st.side, why: 'Nessuna mossa disponibile' };
    else if (st.quiet >= DRAW_PLIES) over = { winner: 0, why: '25 mosse a testa di sole dame senza prese' };
    else if (repKeys().filter(k => k === hashOf(st)).length >= 3) over = { winner: 0, why: 'Posizione ripetuta tre volte' };
    if (over && !resumed) setTimeout(showEnd, 450);
  }
  saveGame();
  render();
  if (!over && isCpu() && st.side !== game.human) cpuTurn();
}
function cpuTurn() {
  thinking = true; render();
  const my = token, d = DIFF[game.diff], t0 = Date.now();
  think(st, { depth: d.depth, time: d.time, noise: d.noise }).then(r => {
    if (my !== token) return;
    setTimeout(() => {
      if (my !== token) return;
      thinking = false;
      if (r.move) play(r.move); else render();
    }, Math.max(0, 450 - (Date.now() - t0)));
  });
}
const STEP_MS = 420;
function play(m) {
  if (animating) return;
  const idx = legal.findIndex(x => sameMove(x, m));
  if (idx < 0) return;
  animating = true; hint = null;
  const board = $('board');
  const sqEl = i => board.querySelector(`.sq[data-i="${i}"]`);
  const pcEl = sqEl(m.from).querySelector('.pc');
  const pts = [m.from, ...m.path].map(i => { const e = sqEl(i); return [e.offsetLeft, e.offsetTop, e.offsetWidth]; });
  const fly = pcEl.cloneNode(true);
  fly.className = pcEl.className.replace(/\b(sel|must|can|ghost|doomed)\b/g, '') + ' fly';
  const w = pts[0][2];
  fly.style.width = fly.style.height = (w * .8) + 'px';
  board.appendChild(fly);
  pcEl.style.visibility = 'hidden';
  board.querySelectorAll('.dot').forEach(d => d.remove());
  const at = p => `translate(${p[0] + w * .1}px,${p[1] + w * .1}px)`;
  const frames = [];
  pts.forEach((p, k) => {
    if (k && m.caps.length) frames.push({ transform: at(p) + ' scale(1.08)', offset: (k - .5) / (pts.length - 1) });
    frames.push({ transform: at(p) + ' scale(1)', offset: k / (pts.length - 1) });
  });
  const dur = STEP_MS * (pts.length - 1) + (m.caps.length ? 0 : 60);
  const anim = fly.animate(frames, { duration: dur, easing: 'ease-in-out', fill: 'forwards' });
  m.caps.forEach((c, k) => {
    const e = sqEl(c) && sqEl(c).querySelector('.pc');
    if (e) setTimeout(() => { e.style.transition = 'opacity .35s, transform .35s'; e.style.opacity = '0'; e.style.transform = 'scale(.6)'; }, STEP_MS * (k + .5));
  });
  const p0 = st.b[m.from], my = token;
  anim.onfinish = () => {
    if (my !== token) { animating = false; return; }
    history.push({ st, last, idx });
    st = applyMove(st, m); last = m; sel = null; prefix = [];
    promoAt = (Math.abs(p0) === 1 && Math.abs(st.b[m.to]) === 2) ? m.to : -1;
    animating = false;
    refresh();
  };
}
function undo() {
  if (!history.length || thinking || animating) return;
  token++; hint = null;
  // contro il computer torna all'ultima posizione in cui toccava a te
  let k = history.length - 1;
  if (isCpu()) while (k >= 0 && history[k].st.side !== game.human) k--;
  if (k < 0) return;
  const h = history[k];
  history.length = k;
  st = h.st; last = h.last; over = null; sel = null; prefix = [];
  closeAll();
  refresh();
}
function prefixOk(m) { for (let i = 0; i < prefix.length; i++) if (m.path[i] !== prefix[i]) return false; return true; }

function tap(i) {
  if (over || thinking || animating || !humanTurn()) return;
  if (sel !== null) {
    const next = legal.filter(m => m.from === sel && prefixOk(m) && m.path[prefix.length] === i);
    if (next.length) {
      const np = prefix.concat(i);
      const done = next.filter(m => m.path.length === np.length);
      if (done.length) { play(done[0]); return; }
      prefix = np; render(); return;
    }
    // presa multipla a metà: tocca altrove per ricominciare
    if (prefix.length && i !== sel && !legal.some(m => m.from === i)) { prefix = []; render(); return; }
  }
  if (legal.some(m => m.from === i)) { sel = (sel === i && !prefix.length) ? null : i; prefix = []; }
  else sel = null;
  render();
}

function flipped() {
  if (isCpu()) return game.human === -1;
  return cfg.rotate && st.side === -1;
}

function render() {
  const { N, b, v } = st;
  const board = $('board');
  board.style.gridTemplateColumns = board.style.gridTemplateRows = `repeat(${N},minmax(0,1fr))`;
  board.className = 'board' + (v.orth ? ' orth' : '');
  const fl = flipped();
  const myTurn = !over && !thinking && humanTurn();
  const movable = new Set(legal.map(m => m.from));
  const cands = sel !== null ? legal.filter(m => m.from === sel && prefixOk(m)) : [];
  const targets = new Set(cands.map(m => m.path[prefix.length]));
  const pending = new Set(); cands.forEach(m => { if (cands.length === 1 || prefix.length) m.caps.slice(0, prefix.length + (cands.length === 1 ? 99 : 0)).forEach(c => pending.add(c)); });
  const lastSq = new Set(last ? [last.from, ...last.path] : []);
  const hintSq = new Set(hint ? [hint.from, ...hint.path] : []);
  const html = [];
  for (let vr = 0; vr < N; vr++) for (let vc = 0; vc < N; vc++) {
    const r = fl ? N - 1 - vr : vr, c = fl ? N - 1 - vc : vc, i = r * N + c;
    const dark = v.orth ? true : playable(v, r, c);
    let cls = 'sq ' + (v.orth ? ((r + c) % 2 ? 'o1' : 'o2') : (dark ? 'dark' : 'light'));
    if (lastSq.has(i)) cls += ' last';
    if (hintSq.has(i)) cls += ' hint';
    if (prefix.includes(i)) cls += ' via';
    if (targets.has(i)) cls += ' target';
    let inner = '';
    const p = b[i];
    if (p) {
      let pc = 'pc ' + (p > 0 ? 'w' : 'b');
      if (Math.abs(p) === 2) pc += ' king';
      if (i === sel) pc += ' sel';
      else if (cfg.hints && movable.has(i) && myTurn) pc += legal[0].caps.length ? ' must' : ' can';
      if (pending.has(i)) pc += ' doomed';
      if (i === promoAt) pc += ' promo';
      if (sel !== null && prefix.length && i === sel) pc += ' ghost';
      inner = `<div class="${pc}">${Math.abs(p) === 2 ? '<span>♛</span>' : ''}</div>`;
    }
    if (targets.has(i)) inner += '<div class="dot"></div>';
    html.push(`<div class="${cls}" data-i="${i}">${inner}</div>`);
  }
  board.innerHTML = html.join('');
  promoAt = -1;
  board.style.setProperty('--kfs', (board.clientWidth / N * .42) + 'px');
  let w = 0, bl = 0, wk = 0, bk = 0;
  for (const p of b) { if (p > 0) { w++; if (p === 2) wk++; } else if (p < 0) { bl++; if (p === -2) bk++; } }
  $('cw').textContent = w + (wk ? ` (${wk}♛)` : '');
  $('cb').textContent = bl + (bk ? ` (${bk}♛)` : '');
  $('vname').textContent = v.name + (isCpu() ? ' · ' + DIFF[game.diff].name : ' · 2 giocatori');
  let msg;
  if (over) msg = endTitle();
  else if (thinking) msg = 'Il computer sta pensando…';
  else if (isCpu()) msg = st.side === game.human ? 'Tocca a te (' + sideName(game.human) + ')' : 'Turno del computer';
  else msg = 'Tocca al ' + sideName(st.side);
  if (myTurn && legal.length && legal[0].caps.length) msg += ' · presa obbligatoria';
  if (myTurn && prefix.length) msg = 'Continua la presa · tocca altrove per annullare';
  $('status').textContent = msg;
  $('status').className = 'status' + (over ? ' over' : '');
  $('turnw').classList.toggle('on', !over && st.side === 1);
  $('turnb').classList.toggle('on', !over && st.side === -1);
  $('undo').disabled = !history.length || thinking || animating;
  $('hintb').disabled = !myTurn;
}

// ---- fine partita, patta, abbandono ----
function endTitle() {
  if (!over) return '';
  if (over.winner === 0) return 'Patta';
  if (isCpu()) return over.winner === game.human ? 'Hai vinto!' : 'Hai perso';
  return 'Vince il ' + sideName(over.winner) + '!';
}
function dialog(o) {
  $('dicon').textContent = o.icon || '';
  $('dtitle').textContent = o.title;
  $('dtext').textContent = o.text || '';
  const set = (id, label, fn) => { const b = $(id); b.hidden = !label; b.textContent = label || ''; b.onclick = () => { closeAll(); fn && fn(); }; };
  set('dok', o.ok, o.onOk); set('dalt', o.alt, o.onAlt); set('dcancel', o.cancel || 'Chiudi', o.onCancel);
  $('dialog').classList.add('open');
}
function showEnd() {
  if (!over) return;
  const win = over.winner !== 0 && (!isCpu() || over.winner === game.human);
  dialog({
    icon: over.winner === 0 ? '🤝' : win ? '🏆' : '😕',
    title: endTitle(), text: over.why,
    ok: 'Rivincita', onOk: () => start(),
    alt: 'Cambia impostazioni', onAlt: openSettings,
    cancel: 'Guarda la scacchiera'
  });
}
function resign() {
  if (over) return;
  const loser = isCpu() ? game.human : st.side;
  dialog({
    icon: '⚑', title: 'Abbandonare la partita?', text: isCpu() ? 'La vittoria andrà al computer.' : 'Abbandona il ' + sideName(loser) + '.',
    ok: 'Abbandona', onOk: () => { token++; thinking = false; over = { winner: -loser, why: 'Il ' + sideName(loser) + ' ha abbandonato' }; saveGame(); render(); setTimeout(showEnd, 200); },
    cancel: 'Continua a giocare'
  });
}
function offerDraw() {
  if (over) return;
  if (!isCpu()) {
    dialog({
      icon: '½', title: 'Il ' + sideName(-st.side) + ' accetta la patta?', text: 'Proposta del ' + sideName(st.side) + '.',
      ok: 'Accetta', onOk: () => { over = { winner: 0, why: 'Patta concordata' }; saveGame(); render(); setTimeout(showEnd, 200); },
      cancel: 'Rifiuta'
    });
    return;
  }
  if (!humanTurn() || thinking) return toast('Aspetta il tuo turno');
  thinking = true; render();
  const my = token;
  // il computer valuta la posizione dal suo punto di vista
  const s = Object.assign({}, st, { side: -st.side, h: undefined });
  think(s, { depth: 8, time: 700 }).then(r => {
    if (my !== token) return;
    thinking = false;
    if (r.score <= 40) { over = { winner: 0, why: 'Il computer ha accettato la patta' }; saveGame(); render(); setTimeout(showEnd, 200); }
    else { render(); toast('Il computer rifiuta la patta: pensa di essere in vantaggio'); }
  });
}
function giveHint() {
  if (!humanTurn() || thinking || animating || over) return;
  thinking = true; render();
  const my = token;
  think(st, { depth: 30, time: 1000 }).then(r => {
    if (my !== token) return;
    thinking = false;
    if (r.move) { hint = r.move; sel = r.move.from; prefix = []; }
    render();
  });
}
let toastT;
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), 2800); }
function closeAll() { document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); }

$('board').addEventListener('click', e => { const s = e.target.closest('.sq'); if (s) tap(+s.dataset.i); });
$('undo').onclick = undo;
$('hintb').onclick = giveHint;
$('gamem').onclick = () => { $('mdraw').disabled = $('mresign').disabled = !!over; $('gmenu').classList.add('open'); };
$('mnew').onclick = () => { closeAll(); start(); };
$('mdraw').onclick = () => { closeAll(); offerDraw(); };
$('mresign').onclick = () => { closeAll(); resign(); };
$('mclose').onclick = closeAll;
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) m.classList.remove('open'); }));
window.addEventListener('resize', () => st && !animating && render());

// impostazioni
const vsel = $('svariant');
for (const k in VARIANTS) vsel.insertAdjacentHTML('beforeend', `<option value="${k}">${VARIANTS[k].name}</option>`);
DIFF.forEach((d, i) => $('sdiff').insertAdjacentHTML('beforeend', `<option value="${i}">${d.name}</option>`));
function syncForm() {
  vsel.value = cfg.variant; $('smode').value = cfg.mode; $('scolor').value = cfg.color; $('sdiff').value = cfg.diff;
  $('shints').checked = cfg.hints; $('srotate').checked = cfg.rotate; showDesc(); toggleRows();
}
function showDesc() { $('vdesc').textContent = VARIANTS[vsel.value].desc; }
function toggleRows() { const cpu = $('smode').value === 'cpu'; $('rowcolor').hidden = !cpu; $('rowdiff').hidden = !cpu; $('rowrotate').hidden = cpu; }
vsel.onchange = showDesc; $('smode').onchange = toggleRows;
function openSettings() { syncForm(); $('settings').classList.add('open'); }
$('opts').onclick = openSettings;
$('sclose').onclick = () => $('settings').classList.remove('open');
$('sapply').onclick = () => {
  cfg = { variant: vsel.value, mode: $('smode').value, color: +$('scolor').value, diff: +$('sdiff').value, hints: $('shints').checked, rotate: $('srotate').checked };
  saveCfg(); closeAll(); start();
};
$('rulesbtn').onclick = () => { $('rtitle').textContent = st.v.name; $('rtext').textContent = st.v.desc; $('rules').classList.add('open'); };
$('rclose').onclick = () => $('rules').classList.remove('open');

// app Android: versione e controllo aggiornamenti
if (window.DamaApp) {
  $('rowupd').hidden = false;
  try { $('sver').textContent = 'Versione ' + DamaApp.version(); } catch (e) {}
  $('supd').onclick = () => { closeAll(); DamaApp.checkUpdates(); };
}

// tasto Indietro di Android: chiude prima finestre e selezioni
window.damaBack = () => {
  const open = document.querySelector('.modal.open');
  if (open) { open.classList.remove('open'); return true; }
  if (sel !== null || hint) { sel = null; prefix = []; hint = null; render(); return true; }
  return false;
};

// riprende la partita salvata, se c'è
let saved = null;
try { saved = JSON.parse(localStorage.getItem('dama-game') || 'null'); } catch (e) {}
if (saved && saved.game && VARIANTS[saved.game.variant] && Array.isArray(saved.moves)) start(saved);
else start();
