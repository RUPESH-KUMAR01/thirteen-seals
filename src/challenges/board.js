// DOM trials. Each takes (root element, finish(win)) and returns a cleanup function.
import { sfx } from '../audio.js';
import { initial, legal, play, status, inCheck } from './chess-engine.js';

const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const el = (root, sel) => root.querySelector(sel);

// ---------- chess: a full game against the Board Keeper ----------
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
export function chess(root, finish) {
  let st = initial(), sel = -1, targets = [], last = null, thinking = false, timer = 0, over = false;
  const worker = new Worker(new URL('./chess-worker.js', import.meta.url), { type: 'module' }); // 3-ply search, ~0.2-1 s
  root.innerHTML = `<div class="gameArea"><div class="gstatus" id="cs"></div><div class="chess" id="cb"></div><div class="gstatus" id="ch">Checkmate the Board Keeper to win. It looks three moves ahead. Pawns promote to queens.</div></div>`;
  const cb = el(root, '#cb'), cells = [];
  for (let i = 0; i < 64; i++) { const d = document.createElement('div'); d.onclick = () => click(i); cb.appendChild(d); cells.push(d); }
  const draw = () => {
    const chk = inCheck(st) ? st.b.indexOf(st.turn === 'w' ? 'K' : 'k') : -1;
    for (let i = 0; i < 64; i++) {
      const p = st.b[i], d = cells[i];
      d.className = (((i >> 3) + (i & 7)) % 2 ? 'd' : 'l') + (p !== '.' ? (p === p.toUpperCase() ? ' w' : ' b') : '') + (i === sel ? ' sel' : '')
        + (targets.some(m => m.to === i) ? ' tgt' : '') + (last && (last.from === i || last.to === i) ? ' last' : '') + (i === chk ? ' chk' : '');
      d.textContent = p === '.' ? '' : GLYPH[p.toLowerCase()];
    }
    el(root, '#cs').textContent = thinking ? 'The Board Keeper is thinking…' : over ? '' : `Move ${(st.ply >> 1) + 1} · ${inCheck(st) ? 'Check! ' : ''}Your move (white)`;
  };
  const end = () => {
    const r = status(st); if (r === 'play') return false;
    over = true; draw();
    el(root, '#cs').textContent = r === 'mate' ? (st.turn === 'b' ? 'Checkmate! The board is yours.' : 'Checkmated. The Keeper wins.') : 'Draw. The seal demands a victory.';
    sfx[r === 'mate' && st.turn === 'b' ? 'good' : 'bad']();
    timer = setTimeout(() => finish(r === 'mate' && st.turn === 'b'), 1400);
    return true;
  };
  const move = m => { st = play(st, m); last = m; sel = -1; targets = []; sfx[m.cap ? 'hit' : 'ui'](); };
  const click = i => {
    if (thinking || over || st.turn !== 'w') return;
    const m = targets.find(t => t.to === i && (!t.promo || t.promo === 'Q'));
    if (m) {
      move(m); if (end()) return;
      thinking = true; draw();
      const asked = performance.now();
      worker.onmessage = e => { timer = setTimeout(() => { move(e.data); thinking = false; if (!end()) draw(); }, Math.max(0, 380 - (performance.now() - asked))); };
      worker.postMessage(st);
      return;
    }
    const p = st.b[i];
    if (p !== '.' && p === p.toUpperCase()) { sel = i; targets = legal(st).filter(t => t.from === i); }
    else { sel = -1; targets = []; }
    draw();
  };
  draw();
  return () => { clearTimeout(timer); worker.terminate(); };
}

// ---------- rock / paper / blade ----------
export function rps(root, finish) {
  const names = ['Rock', 'Paper', 'Blade'], icons = ['✊', '✋', '✌'];
  const tells = [['Their knuckles whiten as the fist tightens.', 'A heavy, closed stance.'], ['Their fingers drift apart, palm open.', 'They brush the air flat.'], ['Two fingers twitch like scissors.', 'A sharp, snipping glance.']];
  let me = 0, them = 0, next;
  root.innerHTML = `<div class="gameArea"><div class="gstatus" id="rs"></div><div class="duelist" id="rt"></div>
    <div class="rps">${icons.map((ic, i) => `<button data-i="${i}" aria-label="${names[i]}">${ic}</button>`).join('')}</div><div class="gstatus" id="rr"></div></div>`;
  const round = () => {
    next = Math.floor(Math.random() * 3);
    const honest = Math.random() < 0.72, shown = honest ? next : (next + 1 + Math.floor(Math.random() * 2)) % 3;
    el(root, '#rt').textContent = `The Duelist: "${tells[shown][Math.floor(Math.random() * 2)]}"`;
    el(root, '#rs').textContent = `You ${me} : ${them} Duelist (first to 3)`;
  };
  root.querySelectorAll('.rps button').forEach(b => b.onclick = () => {
    const i = +b.dataset.i, r = (i - next + 3) % 3;
    el(root, '#rr').textContent = `${icons[i]} vs ${icons[next]}: ` + (r === 0 ? 'Draw.' : r === 1 ? 'You win the exchange!' : 'The Duelist wins the exchange.');
    if (r === 1) { me++; sfx.good(); } else if (r === 2) { them++; sfx.bad(); } else sfx.ui();
    if (me === 3) return finish(true); if (them === 3) return finish(false);
    round();
  });
  round();
  return () => {};
}

// ---------- memory ----------
export function memory(root, finish) {
  const sig = shuffle(['☀', '☾', '★', '♠', '♣', '♥', '♦', '⚡', '☀', '☾', '★', '♠', '♣', '♥', '♦', '⚡']);
  let open = [], found = 0, left = 60, lock = false;
  root.innerHTML = `<div class="gameArea"><div class="gstatus" id="ms"></div><div class="mem" id="mg"></div></div>`;
  const g = el(root, '#mg');
  sig.forEach((s, i) => { const d = document.createElement('div'); d.dataset.i = i; d.setAttribute('role', 'button'); d.onclick = () => flip(d); g.appendChild(d); });
  const status = () => el(root, '#ms').textContent = `Pairs ${found}/8 · ${left}s`;
  const flip = d => {
    if (lock || d.classList.contains('up') || d.classList.contains('done')) return;
    d.classList.add('up'); d.textContent = sig[d.dataset.i]; open.push(d); sfx.ui();
    if (open.length === 2) {
      const [a, b] = open; open = [];
      if (sig[a.dataset.i] === sig[b.dataset.i]) { a.classList.add('done'); b.classList.add('done'); found++; sfx.good(); status(); if (found === 8) finish(true); }
      else { lock = true; setTimeout(() => { a.classList.remove('up'); b.classList.remove('up'); a.textContent = b.textContent = ''; lock = false; }, 650); }
    }
  };
  status();
  const iv = setInterval(() => { left--; status(); if (left <= 0) finish(false); }, 1000);
  return () => clearInterval(iv);
}

// ---------- blackjack ----------
export function blackjack(root, finish) {
  let deck, you, dealer, wins = 0, losses = 0, over = false;
  const suits = ['♠', '♥', '♦', '♣'], ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const val = h => { let t = 0, a = 0; for (const c of h) { if (c.r === 'A') { a++; t += 11; } else t += 'JQK'.includes(c.r) ? 10 : +c.r; } while (t > 21 && a) { t -= 10; a--; } return t; };
  const card = (c, hide) => hide ? `<div class="pc back"></div>` : `<div class="pc ${c.s === '♥' || c.s === '♦' ? 'red' : ''}">${c.r}${c.s}</div>`;
  root.innerHTML = `<div class="gameArea"><div class="gstatus" id="bs"></div><div>Dealer <span id="dv"></span></div><div class="cards21" id="dh"></div>
    <div>You <span id="yv"></span></div><div class="cards21" id="yh"></div><div class="gstatus" id="bm"></div>
    <div class="btns"><button id="hit">Hit</button><button id="stand">Stand</button><button id="deal">Next hand</button></div></div>`;
  const draw = () => {
    el(root, '#bs').textContent = `Hands won ${wins}/3 · lost ${losses}/3`;
    el(root, '#dh').innerHTML = dealer.map((c, i) => card(c, !over && i === 1)).join('');
    el(root, '#yh').innerHTML = you.map(c => card(c)).join('');
    el(root, '#yv').textContent = `(${val(you)})`; el(root, '#dv').textContent = over ? `(${val(dealer)})` : '';
    el(root, '#hit').disabled = el(root, '#stand').disabled = over; el(root, '#deal').disabled = !over;
  };
  const end = (msg, r) => {
    over = true; el(root, '#bm').textContent = msg;
    if (r > 0) { wins++; sfx.good(); } else if (r < 0) { losses++; sfx.bad(); }
    draw();
    if (wins === 3) setTimeout(() => finish(true), 700); else if (losses === 3) setTimeout(() => finish(false), 700);
  };
  const deal = () => {
    deck = shuffle(suits.flatMap(s => ranks.map(r => ({ r, s })))); you = [deck.pop(), deck.pop()]; dealer = [deck.pop(), deck.pop()]; over = false;
    el(root, '#bm').textContent = ''; draw();
    if (val(you) === 21) end(val(dealer) === 21 ? 'Both blackjack: push.' : 'Blackjack!', val(dealer) === 21 ? 0 : 1);
  };
  el(root, '#hit').onclick = () => { you.push(deck.pop()); sfx.ui(); if (val(you) > 21) end('Bust.', -1); else draw(); };
  el(root, '#stand').onclick = () => {
    while (val(dealer) < 17) dealer.push(deck.pop());
    const y = val(you), d = val(dealer);
    end(d > 21 ? 'Dealer busts. You win!' : y > d ? 'You win the hand!' : y < d ? 'Dealer wins.' : 'Push.', d > 21 || y > d ? 1 : y < d ? -1 : 0);
  };
  el(root, '#deal').onclick = deal;
  deal();
  return () => {};
}

// ---------- rhythm ----------
export function rhythm(root, finish) {
  const W = 420, H = 460, lanes = 4, keys = ['d', 'f', 'j', 'k'], bpm = 112, beat = 60 / bpm, travel = 1.5, hitY = H - 60;
  root.innerHTML = `<div class="gameArea"><div class="gstatus" id="rs">Press D F J K as the drums cross the line.</div><canvas class="rhythm" width="${W}" height="${H}"></canvas><div class="gstatus" id="rh"></div></div>`;
  const cv = el(root, 'canvas'), g = cv.getContext('2d');
  const notes = []; let tt = 2;
  for (let i = 0; i < 44; i++) { const lane = (i * 7 + (i >> 2)) % lanes; notes.push({ t: tt, lane, hit: false, miss: false }); if (i % 6 === 5) notes.push({ t: tt, lane: (lane + 2) % lanes, hit: false, miss: false }); tt += i > 24 ? beat * 0.5 * (i % 3 === 0 ? 2 : 1) : beat; }
  const total = notes.length, start = performance.now() / 1000;
  let hits = 0, raf = 0, flashLane = [-9, -9, -9, -9], ended = false, lastBeat = -1;
  const now = () => performance.now() / 1000 - start;
  const onKey = ev => {
    const lane = keys.indexOf(ev.key.toLowerCase()); if (lane < 0) return;
    ev.preventDefault(); flashLane[lane] = now();
    const t = now(); let best = null;
    for (const n of notes) if (!n.hit && !n.miss && n.lane === lane && Math.abs(n.t - t) < 0.14) { if (!best || Math.abs(n.t - t) < Math.abs(best.t - t)) best = n; }
    if (best) { best.hit = true; hits++; sfx.drum(lane); } else sfx.bad();
  };
  addEventListener('keydown', onKey);
  const frame = () => {
    const t = now(); g.fillStyle = '#0a1020'; g.fillRect(0, 0, W, H);
    const lw = W / lanes;
    for (let l = 0; l < lanes; l++) {
      const f = Math.max(0, 1 - (t - flashLane[l]) * 5);
      g.fillStyle = `rgba(95,246,255,${0.05 + f * 0.25})`; g.fillRect(l * lw + 4, 0, lw - 8, H);
      g.fillStyle = '#9fb8d8'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.fillText(keys[l].toUpperCase(), l * lw + lw / 2, H - 18);
    }
    g.fillStyle = '#ff5cc8'; g.fillRect(0, hitY - 2, W, 4);
    const b = Math.floor(t / beat); if (b !== lastBeat && t < tt) { lastBeat = b; sfx.tick(); }
    for (const n of notes) {
      if (!n.hit && !n.miss && t - n.t > 0.14) n.miss = true;
      if (n.hit || n.miss) continue;
      const y = hitY - (n.t - t) / travel * hitY; if (y < -30) continue;
      g.fillStyle = ['#ffcf5a', '#5ff6ff', '#ff7a59', '#9bff6a'][n.lane]; g.beginPath(); g.arc(n.lane * lw + lw / 2, y, 20, 0, 7); g.fill();
    }
    el(root, '#rh').textContent = `Hits ${hits} / ${total} (need ${Math.ceil(total * 0.75)})`;
    if (t > tt + 1 && !ended) { ended = true; return finish(hits >= Math.ceil(total * 0.75)); }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); removeEventListener('keydown', onKey); };
}

// ---------- sliding puzzle ----------
export function slide(root, finish) {
  let s = [1, 2, 3, 4, 5, 6, 7, 8, 0], moves = 0;
  const nb = i => [i - 3, i + 3, i % 3 ? i - 1 : -1, i % 3 < 2 ? i + 1 : -1].filter(j => j >= 0 && j < 9);
  for (let k = 0, last = -1; k < 120; k++) { const z = s.indexOf(0), opts = nb(z).filter(j => j !== last), j = opts[Math.floor(Math.random() * opts.length)]; [s[z], s[j]] = [s[j], s[z]]; last = z; }
  if (s.join() === '1,2,3,4,5,6,7,8,0') [s[0], s[1], s[3], s[4]] = [s[3], s[0], s[4], s[1]]; // never start solved
  root.innerHTML = `<div class="gameArea"><div class="gstatus" id="ss"></div><div class="slide" id="sg"></div></div>`;
  const draw = () => {
    el(root, '#ss').textContent = `Moves: ${moves}`;
    const g = el(root, '#sg'); g.innerHTML = '';
    s.forEach((v, i) => { const d = document.createElement('div'); d.className = v ? '' : 'gap'; d.textContent = v || ''; d.onclick = () => move(i); g.appendChild(d); });
  };
  const move = i => {
    const z = s.indexOf(0); if (!nb(z).includes(i)) return;
    [s[z], s[i]] = [s[i], s[z]]; moves++; sfx.ui(); draw();
    if (s.join() === '1,2,3,4,5,6,7,8,0') finish(true);
  };
  draw();
  return () => {};
}

// ---------- minesweeper ----------
export function mines(root, finish) {
  const W = 9, M = 10; let cells = null, opened = 0, over = false;
  root.innerHTML = `<div class="gameArea"><div class="gstatus" id="ns">Left-click to uncover, right-click to mark a trap.</div><div class="mines" id="ng"></div></div>`;
  const g = el(root, '#ng'), divs = [];
  const around = i => { const x = i % W, y = (i / W) | 0, r = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if ((dx || dy) && nx >= 0 && ny >= 0 && nx < W && ny < W) r.push(ny * W + nx); } return r; };
  const place = first => {
    cells = Array.from({ length: W * W }, () => ({ mine: false, open: false, flag: false, n: 0 }));
    const safe = new Set([first, ...around(first)]); let k = 0;
    while (k < M) { const i = Math.floor(Math.random() * W * W); if (!safe.has(i) && !cells[i].mine) { cells[i].mine = true; k++; } }
    cells.forEach((c, i) => c.n = around(i).filter(j => cells[j].mine).length);
  };
  const open = i => {
    const c = cells[i]; if (c.open || c.flag) return;
    c.open = true; opened++; const d = divs[i]; d.className = 'open'; d.textContent = c.n || '';
    if (!c.n) around(i).forEach(open);
  };
  for (let i = 0; i < W * W; i++) {
    const d = document.createElement('div'); divs.push(d); g.appendChild(d);
    d.onclick = () => {
      if (over) return; if (!cells) place(i);
      if (cells[i].flag) return;
      if (cells[i].mine) { over = true; d.className = 'boom'; d.textContent = '✹'; sfx.boom(); cells.forEach((c, j) => { if (c.mine) { divs[j].className = 'boom'; divs[j].textContent = '✹'; } }); setTimeout(() => finish(false), 900); return; }
      open(i); sfx.ui();
      if (opened === W * W - M) { over = true; finish(true); }
    };
    d.oncontextmenu = ev => { ev.preventDefault(); if (!cells || cells[i].open || over) return; cells[i].flag = !cells[i].flag; d.className = cells[i].flag ? 'flag' : ''; d.textContent = cells[i].flag ? '⚑' : ''; };
  }
  return () => {};
}

export const BOARD = { chess, rps, memory, blackjack, rhythm, slide, mines };
