// Small full-rules chess engine: legal moves, check, castling, en passant, promotion, and a shallow AI.
// Board: 64 chars, index 0 = a8 ... 63 = h1. Uppercase = white, lowercase = black, '.' = empty.
const N = -8, S = 8, E = 1, W = -1;
const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const ROOK = [[-1, 0], [1, 0], [0, -1], [0, 1]], BISHOP = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const isW = c => c >= 'A' && c <= 'Z', colorOf = c => c === '.' ? null : isW(c) ? 'w' : 'b';
const rc = i => [i >> 3, i & 7], idx = (r, c) => r * 8 + c, inB = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

export function initial() {
  return { b: [...'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR'], turn: 'w', castle: 'KQkq', ep: -1, ply: 0 };
}
export const sqName = i => 'abcdefgh'[i & 7] + (8 - (i >> 3));

export function attacked(b, sq, by) {
  const [r, c] = rc(sq), up = by === 'w' ? 1 : -1; // white pawns attack upward (towards row 0)
  for (const dc of [-1, 1]) { const pr = r + up, pc = c + dc; if (inB(pr, pc) && b[idx(pr, pc)] === (by === 'w' ? 'P' : 'p')) return true; }
  for (const [dr, dc] of KNIGHT) { const nr = r + dr, nc = c + dc; if (inB(nr, nc) && b[idx(nr, nc)] === (by === 'w' ? 'N' : 'n')) return true; }
  for (const [dr, dc] of KING) { const nr = r + dr, nc = c + dc; if (inB(nr, nc) && b[idx(nr, nc)] === (by === 'w' ? 'K' : 'k')) return true; }
  const slide = (dirs, kinds) => {
    for (const [dr, dc] of dirs) for (let nr = r + dr, nc = c + dc; inB(nr, nc); nr += dr, nc += dc) {
      const p = b[idx(nr, nc)]; if (p === '.') continue;
      if (colorOf(p) === by && kinds.includes(p.toLowerCase())) return true; break;
    }
    return false;
  };
  return slide(ROOK, 'rq') || slide(BISHOP, 'bq');
}
export const inCheck = (st, color = st.turn) => attacked(st.b, st.b.indexOf(color === 'w' ? 'K' : 'k'), color === 'w' ? 'b' : 'w');

function pseudo(st) {
  const { b, turn } = st, out = [], them = turn === 'w' ? 'b' : 'w';
  for (let i = 0; i < 64; i++) {
    const p = b[i]; if (colorOf(p) !== turn) continue;
    const [r, c] = rc(i), k = p.toLowerCase();
    const add = (to, extra = {}) => out.push({ from: i, to, cap: b[to] !== '.' || extra.ep, ...extra });
    if (k === 'p') {
      const dir = turn === 'w' ? -1 : 1, start = turn === 'w' ? 6 : 1, last = turn === 'w' ? 0 : 7, f = idx(r + dir, c);
      const push = (to, extra) => { if ((to >> 3) !== last) return add(to, extra); for (const pc of 'QNRB') add(to, { promo: turn === 'w' ? pc : pc.toLowerCase(), ...extra }); };
      if (inB(r + dir, c) && b[f] === '.') { push(f); if (r === start && b[idx(r + 2 * dir, c)] === '.') add(idx(r + 2 * dir, c), { double: true }); }
      for (const dc of [-1, 1]) {
        if (!inB(r + dir, c + dc)) continue; const t = idx(r + dir, c + dc);
        if (colorOf(b[t]) === them) push(t); else if (t === st.ep) add(t, { ep: true });
      }
    } else if (k === 'n' || k === 'k') {
      for (const [dr, dc] of k === 'n' ? KNIGHT : KING) { const nr = r + dr, nc = c + dc; if (inB(nr, nc) && colorOf(b[idx(nr, nc)]) !== turn) add(idx(nr, nc)); }
      if (k === 'k') {
        const row = turn === 'w' ? 7 : 0, [ks, qs] = turn === 'w' ? ['K', 'Q'] : ['k', 'q'];
        if (i === idx(row, 4) && !attacked(b, i, them)) {
          if (st.castle.includes(ks) && b[idx(row, 5)] === '.' && b[idx(row, 6)] === '.' && !attacked(b, idx(row, 5), them)) add(idx(row, 6), { castle: 'k' });
          if (st.castle.includes(qs) && b[idx(row, 3)] === '.' && b[idx(row, 2)] === '.' && b[idx(row, 1)] === '.' && !attacked(b, idx(row, 3), them)) add(idx(row, 2), { castle: 'q' });
        }
      }
    } else {
      const dirs = k === 'r' ? ROOK : k === 'b' ? BISHOP : [...ROOK, ...BISHOP];
      for (const [dr, dc] of dirs) for (let nr = r + dr, nc = c + dc; inB(nr, nc); nr += dr, nc += dc) {
        const t = idx(nr, nc), tc = colorOf(b[t]); if (tc === turn) break; add(t); if (tc) break;
      }
    }
  }
  return out;
}

export function play(st, m) {
  const b = st.b.slice(), p = b[m.from], row = st.turn === 'w' ? 7 : 0;
  b[m.to] = m.promo || p; b[m.from] = '.';
  if (m.ep) b[m.to + (st.turn === 'w' ? S : N)] = '.';
  if (m.castle === 'k') { b[idx(row, 5)] = b[idx(row, 7)]; b[idx(row, 7)] = '.'; }
  if (m.castle === 'q') { b[idx(row, 3)] = b[idx(row, 0)]; b[idx(row, 0)] = '.'; }
  let castle = st.castle;
  const strip = (sq, ch) => { if (m.from === sq || m.to === sq) castle = castle.replace(ch, ''); };
  strip(60, 'K'); strip(60, 'Q'); strip(4, 'k'); strip(4, 'q'); strip(63, 'K'); strip(56, 'Q'); strip(7, 'k'); strip(0, 'q');
  return { b, turn: st.turn === 'w' ? 'b' : 'w', castle, ep: m.double ? (m.from + m.to) / 2 : -1, ply: st.ply + 1 };
}

export const legal = st => pseudo(st).filter(m => !inCheck(play(st, m), st.turn));
export function status(st) {
  const moves = legal(st);
  if (!moves.length) return inCheck(st) ? 'mate' : 'stalemate';
  const pieces = st.b.filter(p => p !== '.' && p.toLowerCase() !== 'k');
  if (!pieces.length || (pieces.length === 1 && 'bn'.includes(pieces[0].toLowerCase()))) return 'insufficient';
  return st.ply >= 400 ? 'long' : 'play';
}

// ---------- AI ----------
const VAL = { p: 100, n: 310, b: 325, r: 500, q: 900, k: 0 };
const centre = i => { const [r, c] = rc(i); return 3.5 - Math.max(Math.abs(r - 3.5), Math.abs(c - 3.5)); };
function evaluate(b) { // from white's view
  let s = 0;
  for (let i = 0; i < 64; i++) {
    const p = b[i]; if (p === '.') continue;
    const k = p.toLowerCase(), w = isW(p), [r] = rc(i);
    let v = VAL[k];
    if (k === 'n' || k === 'b') v += centre(i) * 8;
    if (k === 'p') v += (w ? 6 - r : r - 1) * 6 + (centre(i) > 1.5 ? 10 : 0);
    if (k === 'q' || k === 'r') v += centre(i) * 2;
    s += w ? v : -v;
  }
  return s;
}
const order = (st, ms) => ms.sort((a, b) => (b.cap ? VAL[st.b[b.to].toLowerCase()] || 100 : 0) - (a.cap ? VAL[st.b[a.to].toLowerCase()] || 100 : 0));
function quiesce(st, alpha, beta, depth) {
  const stand = evaluate(st.b) * (st.turn === 'w' ? 1 : -1);
  if (stand >= beta || depth === 0) return stand;
  if (stand > alpha) alpha = stand;
  for (const m of order(st, legal(st).filter(m => m.cap))) {
    const v = -quiesce(play(st, m), -beta, -alpha, depth - 1);
    if (v >= beta) return v; if (v > alpha) alpha = v;
  }
  return alpha;
}
function search(st, depth, alpha, beta) {
  const ms = legal(st);
  if (!ms.length) return inCheck(st) ? -100000 - depth : 0;
  if (depth === 0) return quiesce(st, alpha, beta, 4);
  for (const m of order(st, ms)) {
    const v = -search(play(st, m), depth - 1, -beta, -alpha);
    if (v >= beta) return v; if (v > alpha) alpha = v;
  }
  return alpha;
}
export function bestMove(st, depth = 2, noise = 18) {
  let best = null, bv = -Infinity;
  for (const m of order(st, legal(st))) {
    const v = -search(play(st, m), depth - 1, -Infinity, Infinity) + Math.random() * noise; // noise: varied, beatable play
    if (v > bv) { bv = v; best = m; }
  }
  return best;
}
