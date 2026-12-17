// Chess Atlas engine: a 0x88 alpha-beta engine written for this project.
// Runs as a Web Worker (or imported in Node for tests).
// Messages in : {type:'search', fen, moves:[uci], level, movetime, depth, book, id}
//               {type:'book', data}  (opening book learned from the game database)
// Messages out: {type:'info', depth, score, pv, nodes, id}, {type:'bestmove', move, score, depth, pv, fromBook, id}

const WHITE = 0, BLACK = 1;
const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
const EMPTY = 0;
const pc = (type, color) => type | (color << 3);
const typeOf = p => p & 7;
const colorOf = p => p >> 3;

const N_OFF = [33, 31, 18, 14, -33, -31, -18, -14];
const B_OFF = [15, 17, -15, -17];
const R_OFF = [1, -1, 16, -16];
const K_OFF = [1, -1, 16, -16, 15, 17, -15, -17];

const VAL_MG = [0, 82, 337, 365, 477, 1025, 0];
const VAL_EG = [0, 94, 281, 297, 512, 936, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0];

// Piece-square tables, written from White's view with a8 first.
const T = {
  [PAWN]: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  [KNIGHT]: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  [BISHOP]: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  [ROOK]: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  [QUEEN]: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  K_MG: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
  K_EG: [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50],
};
const PAWN_EG = [0,0,0,0,0,0,0,0, 90,90,90,90,90,90,90,90, 50,50,50,50,50,50,50,50, 30,30,30,30,30,30,30,30, 15,15,15,15,15,15,15,15, 5,5,5,5,5,5,5,5, 0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0];

// PST_MG[piece][sq] / PST_EG[piece][sq] include material, indexed by 0x88 square.
const PST_MG = [], PST_EG = [];
for (let p = 0; p < 16; p++) { PST_MG.push(new Int16Array(128)); PST_EG.push(new Int16Array(128)); }
for (let color = 0; color < 2; color++) for (let t = 1; t <= 6; t++) for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
  const sq = r * 16 + f;
  const idx = color === WHITE ? (7 - r) * 8 + f : r * 8 + f;
  let mg, eg;
  if (t === KING) { mg = T.K_MG[idx]; eg = T.K_EG[idx]; }
  else if (t === PAWN) { mg = T[PAWN][idx]; eg = PAWN_EG[idx]; }
  else { mg = T[t][idx]; eg = T[t][idx]; }
  PST_MG[pc(t, color)][sq] = VAL_MG[t] + mg;
  PST_EG[pc(t, color)][sq] = VAL_EG[t] + eg;
}

// ---- Zobrist keys (pairs of 32-bit ints)
let seed = 0x9e3779b9;
function rnd() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; }
const ZP = []; for (let i = 0; i < 16 * 128 * 2; i++) ZP.push(rnd());
const ZC = []; for (let i = 0; i < 32; i++) ZC.push(rnd());
const ZE = []; for (let i = 0; i < 16; i++) ZE.push(rnd());
const ZS = [rnd(), rnd()];

const CASTLE_MASK = new Uint8Array(128).fill(15);
CASTLE_MASK[4] = 15 & ~3; CASTLE_MASK[0] = 15 & ~2; CASTLE_MASK[7] = 15 & ~1;
CASTLE_MASK[116] = 15 & ~12; CASTLE_MASK[112] = 15 & ~8; CASTLE_MASK[119] = 15 & ~4;

// Move encoding: from(7) | to(7)<<7 | promo(3)<<14 | flag(4)<<17
const F_CAP = 1, F_EP = 2, F_CASTLE = 4, F_DOUBLE = 8;
const mFrom = m => m & 127, mTo = m => (m >> 7) & 127, mPromo = m => (m >> 14) & 7, mFlag = m => (m >> 17) & 15;
const mk = (f, t, promo = 0, flag = 0) => f | (t << 7) | (promo << 14) | (flag << 17);

const sqName = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
const parseSq = n => (n.charCodeAt(1) - 49) * 16 + (n.charCodeAt(0) - 97);

export class Position {
  constructor(fen) {
    this.b = new Uint8Array(128);
    this.hist = [];      // undo stack
    this.keys = [];      // hash history for repetition
    this.load(fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  }
  load(fen) {
    const [placement, side, castle, ep, half] = fen.trim().split(/\s+/);
    this.b.fill(0);
    let r = 7, f = 0;
    for (const ch of placement) {
      if (ch === '/') { r--; f = 0; continue; }
      if (ch >= '1' && ch <= '8') { f += +ch; continue; }
      const color = ch === ch.toUpperCase() ? WHITE : BLACK;
      const t = ' pnbrqk'.indexOf(ch.toLowerCase());
      this.b[r * 16 + f] = pc(t, color); f++;
    }
    this.side = side === 'b' ? BLACK : WHITE;
    this.castle = (castle.includes('K') ? 1 : 0) | (castle.includes('Q') ? 2 : 0) | (castle.includes('k') ? 4 : 0) | (castle.includes('q') ? 8 : 0);
    this.ep = ep && ep !== '-' ? parseSq(ep) : -1;
    this.half = +(half || 0);
    this.hist.length = 0; this.keys.length = 0;
    this.recompute();
  }
  recompute() {
    this.mg = [0, 0]; this.eg = [0, 0]; this.phase = 0; this.king = [0, 0];
    this.hlo = 0; this.hhi = 0;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = this.b[s]; if (!p) continue;
      this.addPiece(s, p);
    }
    if (this.side) { this.hlo ^= ZS[0]; this.hhi ^= ZS[1]; }
    this.hlo ^= ZC[this.castle]; this.hhi ^= ZC[this.castle + 16];
    if (this.ep >= 0) { this.hlo ^= ZE[this.ep & 7]; this.hhi ^= ZE[(this.ep & 7) + 8]; }
  }
  addPiece(s, p) {
    const c = colorOf(p);
    this.mg[c] += PST_MG[p][s]; this.eg[c] += PST_EG[p][s]; this.phase += PHASE[typeOf(p)];
    if (typeOf(p) === KING) this.king[c] = s;
    const i = (p * 128 + s) * 2; this.hlo ^= ZP[i]; this.hhi ^= ZP[i + 1];
  }
  removePiece(s, p) {
    const c = colorOf(p);
    this.mg[c] -= PST_MG[p][s]; this.eg[c] -= PST_EG[p][s]; this.phase -= PHASE[typeOf(p)];
    const i = (p * 128 + s) * 2; this.hlo ^= ZP[i]; this.hhi ^= ZP[i + 1];
  }
  fen() {
    let out = '';
    for (let r = 7; r >= 0; r--) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 16 + f];
        if (!p) { empty++; continue; }
        if (empty) { out += empty; empty = 0; }
        const ch = ' pnbrqk'[typeOf(p)];
        out += colorOf(p) === WHITE ? ch.toUpperCase() : ch;
      }
      if (empty) out += empty;
      if (r) out += '/';
    }
    const c = (this.castle & 1 ? 'K' : '') + (this.castle & 2 ? 'Q' : '') + (this.castle & 4 ? 'k' : '') + (this.castle & 8 ? 'q' : '');
    return `${out} ${this.side ? 'b' : 'w'} ${c || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.half} 1`;
  }
  attacked(s, by) {
    const b = this.b;
    // pawns
    if (by === WHITE) {
      let t = s - 15; if (!(t & 0x88) && b[t] === pc(PAWN, WHITE)) return true;
      t = s - 17; if (!(t & 0x88) && b[t] === pc(PAWN, WHITE)) return true;
    } else {
      let t = s + 15; if (!(t & 0x88) && b[t] === pc(PAWN, BLACK)) return true;
      t = s + 17; if (!(t & 0x88) && b[t] === pc(PAWN, BLACK)) return true;
    }
    const kn = pc(KNIGHT, by), kg = pc(KING, by), bi = pc(BISHOP, by), ro = pc(ROOK, by), qu = pc(QUEEN, by);
    for (const o of N_OFF) { const t = s + o; if (!(t & 0x88) && b[t] === kn) return true; }
    for (const o of K_OFF) { const t = s + o; if (!(t & 0x88) && b[t] === kg) return true; }
    for (const o of B_OFF) {
      let t = s + o;
      while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === bi || p === qu) return true; break; } t += o; }
    }
    for (const o of R_OFF) {
      let t = s + o;
      while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === ro || p === qu) return true; break; } t += o; }
    }
    return false;
  }
  inCheck(c = this.side) { return this.attacked(this.king[c], c ^ 1); }

  gen(capsOnly = false) {
    const b = this.b, us = this.side, them = us ^ 1, out = [];
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = b[s]; if (!p || colorOf(p) !== us) continue;
      const t = typeOf(p);
      if (t === PAWN) {
        const dir = us === WHITE ? 16 : -16, startRank = us === WHITE ? 1 : 6, promoRank = us === WHITE ? 7 : 0;
        const one = s + dir;
        if (!(one & 0x88) && !b[one]) {
          if ((one >> 4) === promoRank) { for (const pr of [QUEEN, ROOK, BISHOP, KNIGHT]) out.push(mk(s, one, pr)); }
          else if (!capsOnly) {
            out.push(mk(s, one));
            const two = one + dir;
            if ((s >> 4) === startRank && !b[two]) out.push(mk(s, two, 0, F_DOUBLE));
          }
        }
        for (const d of [dir - 1, dir + 1]) {
          const to = s + d; if (to & 0x88) continue;
          if (b[to] && colorOf(b[to]) === them) {
            if ((to >> 4) === promoRank) { for (const pr of [QUEEN, ROOK, BISHOP, KNIGHT]) out.push(mk(s, to, pr, F_CAP)); }
            else out.push(mk(s, to, 0, F_CAP));
          } else if (to === this.ep) out.push(mk(s, to, 0, F_CAP | F_EP));
        }
      } else if (t === KNIGHT || t === KING) {
        for (const o of (t === KNIGHT ? N_OFF : K_OFF)) {
          const to = s + o; if (to & 0x88) continue;
          const q = b[to];
          if (!q) { if (!capsOnly) out.push(mk(s, to)); }
          else if (colorOf(q) === them) out.push(mk(s, to, 0, F_CAP));
        }
        if (t === KING && !capsOnly) {
          if (us === WHITE && s === 4) {
            if ((this.castle & 1) && !b[5] && !b[6] && b[7] === pc(ROOK, WHITE) && !this.attacked(4, them) && !this.attacked(5, them) && !this.attacked(6, them)) out.push(mk(4, 6, 0, F_CASTLE));
            if ((this.castle & 2) && !b[3] && !b[2] && !b[1] && b[0] === pc(ROOK, WHITE) && !this.attacked(4, them) && !this.attacked(3, them) && !this.attacked(2, them)) out.push(mk(4, 2, 0, F_CASTLE));
          } else if (us === BLACK && s === 116) {
            if ((this.castle & 4) && !b[117] && !b[118] && b[119] === pc(ROOK, BLACK) && !this.attacked(116, them) && !this.attacked(117, them) && !this.attacked(118, them)) out.push(mk(116, 118, 0, F_CASTLE));
            if ((this.castle & 8) && !b[115] && !b[114] && !b[113] && b[112] === pc(ROOK, BLACK) && !this.attacked(116, them) && !this.attacked(115, them) && !this.attacked(114, them)) out.push(mk(116, 114, 0, F_CASTLE));
          }
        }
      } else {
        const offs = t === BISHOP ? B_OFF : t === ROOK ? R_OFF : K_OFF;
        for (const o of offs) {
          let to = s + o;
          while (!(to & 0x88)) {
            const q = b[to];
            if (!q) { if (!capsOnly) out.push(mk(s, to)); }
            else { if (colorOf(q) === them) out.push(mk(s, to, 0, F_CAP)); break; }
            to += o;
          }
        }
      }
    }
    return out;
  }

  make(m) {
    const b = this.b, from = mFrom(m), to = mTo(m), flag = mFlag(m), us = this.side;
    const p = b[from];
    let cap = b[to], capSq = to;
    if (flag & F_EP) { capSq = us === WHITE ? to - 16 : to + 16; cap = b[capSq]; }
    this.hist.push([m, cap, this.castle, this.ep, this.half, this.hlo, this.hhi]);
    this.keys.push(this.hlo, this.hhi);
    if (cap) { this.removePiece(capSq, cap); b[capSq] = 0; }
    this.removePiece(from, p); b[from] = 0;
    const promo = mPromo(m);
    const np = promo ? pc(promo, us) : p;
    b[to] = np; this.addPiece(to, np);
    if (flag & F_CASTLE) {
      let rf, rt;
      if (to === 6) { rf = 7; rt = 5; } else if (to === 2) { rf = 0; rt = 3; } else if (to === 118) { rf = 119; rt = 117; } else { rf = 112; rt = 115; }
      const rook = b[rf]; this.removePiece(rf, rook); b[rf] = 0; b[rt] = rook; this.addPiece(rt, rook);
    }
    // hash: castling, ep, side
    this.hlo ^= ZC[this.castle]; this.hhi ^= ZC[this.castle + 16];
    this.castle &= CASTLE_MASK[from] & CASTLE_MASK[to];
    this.hlo ^= ZC[this.castle]; this.hhi ^= ZC[this.castle + 16];
    if (this.ep >= 0) { this.hlo ^= ZE[this.ep & 7]; this.hhi ^= ZE[(this.ep & 7) + 8]; }
    this.ep = (flag & F_DOUBLE) ? (from + to) >> 1 : -1;
    if (this.ep >= 0) { this.hlo ^= ZE[this.ep & 7]; this.hhi ^= ZE[(this.ep & 7) + 8]; }
    this.half = (cap || typeOf(p) === PAWN) ? 0 : this.half + 1;
    this.side ^= 1; this.hlo ^= ZS[0]; this.hhi ^= ZS[1];
    if (this.attacked(this.king[us], us ^ 1)) { this.unmake(); return false; }
    return true;
  }
  unmake() {
    const [m, cap, castle, ep, half, hlo, hhi] = this.hist.pop();
    this.keys.length -= 2;
    const b = this.b, from = mFrom(m), to = mTo(m), flag = mFlag(m);
    this.side ^= 1;
    const us = this.side;
    const moved = b[to];
    this.removePiece(to, moved); b[to] = 0;
    const orig = mPromo(m) ? pc(PAWN, us) : moved;
    b[from] = orig; this.addPiece(from, orig);
    if (cap) { const capSq = (flag & F_EP) ? (us === WHITE ? to - 16 : to + 16) : to; b[capSq] = cap; this.addPiece(capSq, cap); }
    if (flag & F_CASTLE) {
      let rf, rt;
      if (to === 6) { rf = 7; rt = 5; } else if (to === 2) { rf = 0; rt = 3; } else if (to === 118) { rf = 119; rt = 117; } else { rf = 112; rt = 115; }
      const rook = b[rt]; this.removePiece(rt, rook); b[rt] = 0; b[rf] = rook; this.addPiece(rf, rook);
    }
    this.castle = castle; this.ep = ep; this.half = half; this.hlo = hlo; this.hhi = hhi;
  }
  makeNull() {
    this.hist.push([0, 0, this.castle, this.ep, this.half, this.hlo, this.hhi]);
    this.keys.push(this.hlo, this.hhi);
    if (this.ep >= 0) { this.hlo ^= ZE[this.ep & 7]; this.hhi ^= ZE[(this.ep & 7) + 8]; }
    this.ep = -1; this.side ^= 1; this.hlo ^= ZS[0]; this.hhi ^= ZS[1]; this.half++;
  }
  unmakeNull() {
    const [, , castle, ep, half, hlo, hhi] = this.hist.pop();
    this.keys.length -= 2;
    this.side ^= 1; this.castle = castle; this.ep = ep; this.half = half; this.hlo = hlo; this.hhi = hhi;
  }
  legal() { const out = []; for (const m of this.gen()) { if (this.make(m)) { this.unmake(); out.push(m); } } return out; }
  isRepetition() {
    const k = this.keys, n = k.length;
    for (let i = n - 4, steps = 2; i >= 0 && steps <= this.half; i -= 4, steps += 2) {
      if (k[i] === this.hlo && k[i + 1] === this.hhi) return true;
    }
    return false;
  }
  uci(m) { const pr = mPromo(m); return sqName(mFrom(m)) + sqName(mTo(m)) + (pr ? ' pnbrqk'[pr] : ''); }
  parseUci(u) {
    const from = parseSq(u.slice(0, 2)), to = parseSq(u.slice(2, 4));
    const pr = u.length > 4 ? ' pnbrqk'.indexOf(u[4]) : 0;
    return this.legal().find(m => mFrom(m) === from && mTo(m) === to && mPromo(m) === pr) || 0;
  }
}

// ---------------------------------------------------------------- evaluation
const CENTER_DIST = new Int8Array(128);
for (let s = 0; s < 128; s++) if (!(s & 0x88)) {
  const r = s >> 4, f = s & 7;
  CENTER_DIST[s] = Math.max(3 - r, r - 4) + Math.max(3 - f, f - 4);
}

export function evaluate(pos) {
  const ph = Math.min(pos.phase, 24);
  let score = ((pos.mg[0] - pos.mg[1]) * ph + (pos.eg[0] - pos.eg[1]) * (24 - ph)) / 24;
  const b = pos.b;
  const pawnFiles = [new Int8Array(8), new Int8Array(8)];
  const bishops = [0, 0], nonPawn = [0, 0], pawns = [0, 0];
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = b[s]; if (!p) continue;
    const t = typeOf(p), c = colorOf(p);
    if (t === PAWN) { pawnFiles[c][s & 7]++; pawns[c]++; }
    else if (t !== KING) { nonPawn[c] += VAL_EG[t]; if (t === BISHOP) bishops[c]++; }
  }
  for (let c = 0; c < 2; c++) {
    const sign = c === WHITE ? 1 : -1;
    if (bishops[c] >= 2) score += sign * 30;
    for (let f = 0; f < 8; f++) {
      const n = pawnFiles[c][f];
      if (!n) continue;
      if (n > 1) score -= sign * 12 * (n - 1);
      if ((f === 0 || !pawnFiles[c][f - 1]) && (f === 7 || !pawnFiles[c][f + 1])) score -= sign * 12 * n;
    }
  }
  // passed pawns and rooks on open files
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = b[s]; if (!p) continue;
    const t = typeOf(p), c = colorOf(p), f = s & 7, sign = c === WHITE ? 1 : -1;
    if (t === PAWN) {
      const r = s >> 4; let passed = true;
      const dir = c === WHITE ? 16 : -16;
      for (let x = s + dir; !(x & 0x88) && passed; x += dir) {
        for (const df of [-1, 0, 1]) {
          const y = x + df; if (f + df < 0 || f + df > 7) continue;
          if (b[y] === pc(PAWN, c ^ 1)) { passed = false; break; }
        }
      }
      if (passed) { const adv = c === WHITE ? r : 7 - r; score += sign * (adv * adv * (24 - ph) / 24 * 3 + adv * 4); }
    } else if (t === ROOK) {
      if (!pawnFiles[c][f]) score += sign * (pawnFiles[c ^ 1][f] ? 10 : 20);
    }
  }
  // mop-up: drive a bare king to the edge
  for (let c = 0; c < 2; c++) {
    const o = c ^ 1;
    if (pawns[o] === 0 && nonPawn[o] === 0 && nonPawn[c] >= 500) {
      const sign = c === WHITE ? 1 : -1;
      const ek = pos.king[o], mk_ = pos.king[c];
      const dist = Math.abs((ek >> 4) - (mk_ >> 4)) + Math.abs((ek & 7) - (mk_ & 7));
      score += sign * (CENTER_DIST[ek] * 12 + (14 - dist) * 6 + 200);
    }
  }
  // insufficient material
  if (pawns[0] + pawns[1] === 0 && nonPawn[0] <= 320 && nonPawn[1] <= 320) return 0;
  return pos.side === WHITE ? score : -score;
}

// ---------------------------------------------------------------- search
const MATE = 30000, INF = 32000;
const TT_SIZE = 1 << 20, TT_MASK = TT_SIZE - 1;
const ttLo = new Int32Array(TT_SIZE), ttHi = new Int32Array(TT_SIZE), ttMove = new Int32Array(TT_SIZE);
const ttScore = new Int16Array(TT_SIZE), ttDepth = new Int8Array(TT_SIZE), ttFlag = new Int8Array(TT_SIZE);
const EXACT = 1, LOWER = 2, UPPER = 3;
const MVV = [0, 100, 300, 310, 500, 900, 2000];

export class Searcher {
  constructor(pos) { this.pos = pos; this.killers = []; this.history = new Int32Array(16 * 128); }
  stopCheck() {
    if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) this.stop = true;
    return this.stop;
  }
  order(moves, ttm, ply) {
    const b = this.pos.b, k = this.killers[ply] || [];
    const scored = moves.map(m => {
      let s = 0;
      if (m === ttm) s = 1e7;
      else if (mFlag(m) & F_CAP) s = 1e6 + MVV[typeOf(b[mTo(m)]) || PAWN] * 10 - MVV[typeOf(b[mFrom(m)])] / 10;
      else if (mPromo(m)) s = 9e5 + mPromo(m);
      else if (m === k[0]) s = 8e5; else if (m === k[1]) s = 7e5;
      else s = this.history[b[mFrom(m)] * 128 + mTo(m)];
      return [s, m];
    });
    scored.sort((a, c) => c[0] - a[0]);
    return scored.map(x => x[1]);
  }
  quiesce(alpha, beta, ply) {
    if (this.stopCheck()) return 0;
    const pos = this.pos;
    const stand = evaluate(pos);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (ply > 60) return stand;
    for (const m of this.order(pos.gen(true), 0, ply)) {
      if (!pos.make(m)) continue;
      const sc = -this.quiesce(-beta, -alpha, ply + 1);
      pos.unmake();
      if (this.stop) return 0;
      if (sc >= beta) return beta;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }
  search(depth, alpha, beta, ply, allowNull = true) {
    const pos = this.pos;
    if (ply > 0 && (pos.half >= 100 || pos.isRepetition())) return 0;
    const check = pos.inCheck();
    if (check) depth++;
    if (depth <= 0) return this.quiesce(alpha, beta, ply);
    if (this.stopCheck()) return 0;
    const idx = pos.hlo & TT_MASK;
    let ttm = 0;
    if (ttLo[idx] === pos.hlo && ttHi[idx] === pos.hhi) {
      ttm = ttMove[idx];
      if (ply > 0 && ttDepth[idx] >= depth) {
        let s = ttScore[idx];
        if (s > MATE - 500) s -= ply; else if (s < -MATE + 500) s += ply;
        const fl = ttFlag[idx];
        if (fl === EXACT || (fl === LOWER && s >= beta) || (fl === UPPER && s <= alpha)) return s;
      }
    }
    const pvNode = beta - alpha > 1;
    // null-move pruning
    if (allowNull && !check && !pvNode && depth >= 3 && pos.phase > 2 && evaluate(pos) >= beta) {
      pos.makeNull();
      const s = -this.search(depth - 3, -beta, -beta + 1, ply + 1, false);
      pos.unmakeNull();
      if (this.stop) return 0;
      if (s >= beta) return beta;
    }
    const moves = this.order(pos.gen(), ttm, ply);
    let best = -INF, bestMove = 0, legal = 0, origAlpha = alpha;
    for (const m of moves) {
      if (!pos.make(m)) continue;
      legal++;
      let sc;
      const quiet = !(mFlag(m) & F_CAP) && !mPromo(m);
      if (ply === 0 && this.rootNoise) {
        // weaker levels: exact score for every root move, then a little randomness
        sc = -this.search(depth - 1, -INF, INF, ply + 1);
        pos.unmake();
        if (this.stop) return 0;
        const noisy = sc + this.rootNoise(m);
        if (noisy > this.noisyBest) { this.noisyBest = noisy; this.rootBest = m; best = sc; bestMove = m; }
        continue;
      }
      if (legal === 1) sc = -this.search(depth - 1, -beta, -alpha, ply + 1);
      else {
        let r = (quiet && !check && depth >= 3 && legal > 4 && !pos.inCheck()) ? 1 + (legal > 10 ? 1 : 0) : 0;
        sc = -this.search(depth - 1 - r, -alpha - 1, -alpha, ply + 1);
        if (sc > alpha && (r || sc < beta)) sc = -this.search(depth - 1, -beta, -alpha, ply + 1);
      }
      pos.unmake();
      if (this.stop) return 0;
      if (sc > best) { best = sc; bestMove = m; if (ply === 0) this.rootBest = m; }
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) {
        if (quiet) {
          const k = this.killers[ply] || (this.killers[ply] = [0, 0]);
          if (k[0] !== m) { k[1] = k[0]; k[0] = m; }
          this.history[pos.b[mFrom(m)] * 128 + mTo(m)] += depth * depth;
        }
        break;
      }
    }
    if (!legal) return check ? -MATE + ply : 0;
    let store = best;
    if (store > MATE - 500) store += ply; else if (store < -MATE + 500) store -= ply;
    ttLo[idx] = pos.hlo; ttHi[idx] = pos.hhi; ttMove[idx] = bestMove; ttScore[idx] = store; ttDepth[idx] = depth;
    ttFlag[idx] = best <= origAlpha ? UPPER : best >= beta ? LOWER : EXACT;
    return best;
  }
  pv(max = 12) {
    const pos = this.pos, out = [];
    for (let i = 0; i < max; i++) {
      const idx = pos.hlo & TT_MASK;
      if (ttLo[idx] !== pos.hlo || ttHi[idx] !== pos.hhi || !ttMove[idx]) break;
      const m = ttMove[idx];
      if (!pos.legal().includes(m)) break;
      out.push(pos.uci(m)); pos.make(m);
    }
    for (let i = 0; i < out.length; i++) pos.unmake();
    return out;
  }
  go({ maxDepth = 64, movetime = 1000, onInfo, noise = 0 }) {
    this.nodes = 0; this.stop = false; this.deadline = Date.now() + movetime;
    this.rootNoise = noise ? (() => { const cache = new Map(); return m => { if (!cache.has(m)) cache.set(m, Math.round((Math.random() * 2 - 1) * noise)); return cache.get(m); }; })() : null;
    let bestMove = 0, bestScore = 0, done = 0;
    const legal = this.pos.legal();
    if (legal.length === 1) return { move: this.pos.uci(legal[0]), score: 0, depth: 0, pv: [this.pos.uci(legal[0])] };
    for (let d = 1; d <= maxDepth; d++) {
      this.rootBest = 0; this.noisyBest = -INF * 2;
      const sc = this.search(d, -INF, INF, 0);
      if (this.stop && d > 1) { if (this.rootBest && done) { /* partial iteration: keep previous */ } break; }
      bestMove = this.rootBest || bestMove; bestScore = sc; done = d;
      const pv = this.pv();
      if (onInfo) onInfo({ depth: d, score: sc, pv, nodes: this.nodes });
      if (Math.abs(sc) > MATE - 100) break;
      if (Date.now() > this.deadline - movetime * 0.45) break;
    }
    if (!bestMove) bestMove = legal[0];
    return { move: this.pos.uci(bestMove), score: bestScore, depth: done, pv: this.pv() };
  }
}

// ---------------------------------------------------------------- levels and book
export const LEVELS = [
  null,
  { name: 'Pawn',        depth: 1, time: 150,  noise: 300, blunder: 0.35, book: 0.6 },
  { name: 'Knight',      depth: 2, time: 250,  noise: 160, blunder: 0.12, book: 0.8 },
  { name: 'Bishop',      depth: 3, time: 400,  noise: 80,  blunder: 0.03, book: 1 },
  { name: 'Rook',        depth: 4, time: 600,  noise: 35,  blunder: 0,    book: 1 },
  { name: 'Queen',       depth: 6, time: 1000, noise: 15,  blunder: 0,    book: 1 },
  { name: 'King',        depth: 64, time: 1800, noise: 0,  blunder: 0,    book: 1 },
  { name: 'Grandmaster', depth: 64, time: 3500, noise: 0,  blunder: 0,    book: 1 },
  { name: 'Atlas',       depth: 64, time: 7000, noise: 0,  blunder: 0,    book: 1 },
];

let BOOK = null;
const bookKey = fen => fen.split(' ').slice(0, 4).join(' ');

function bookMove(pos, level) {
  if (!BOOK) return null;
  const entries = BOOK[bookKey(pos.fen())];
  if (!entries || !entries.length) return null;
  const strong = level >= 6;
  let total = 0;
  const weights = entries.map(([u, n, score, theory]) => {
    let w = n + (theory ? 2 : 0);
    if (strong) w *= Math.max(0.05, score) ** 2;
    total += w; return w;
  });
  if (total <= 0) return null;
  let x = Math.random() * total;
  for (let i = 0; i < entries.length; i++) { x -= weights[i]; if (x <= 0) { const m = pos.parseUci(entries[i][0]); if (m) return entries[i][0]; } }
  return null;
}

export function think({ fen, moves = [], level = 5, movetime, depth, onInfo, useBook = true }) {
  const pos = new Position(fen);
  for (const u of moves) { const m = pos.parseUci(u); if (!m) break; pos.make(m); }
  const L = LEVELS[level] || LEVELS[5];
  if (useBook && Math.random() < L.book) {
    const bm = bookMove(pos, level);
    if (bm) return { move: bm, score: 0, depth: 0, pv: [bm], fromBook: true };
  }
  const legal = pos.legal();
  if (!legal.length) return { move: null, score: 0, depth: 0, pv: [] };
  if (L.blunder && Math.random() < L.blunder) {
    const m = legal[Math.floor(Math.random() * legal.length)];
    return { move: pos.uci(m), score: 0, depth: 0, pv: [pos.uci(m)], random: true };
  }
  const s = new Searcher(pos);
  return s.go({ maxDepth: depth || L.depth, movetime: movetime || L.time, onInfo, noise: L.noise });
}

export function perft(pos, d) {
  if (d === 0) return 1;
  let n = 0;
  for (const m of pos.gen()) { if (pos.make(m)) { n += perft(pos, d - 1); pos.unmake(); } }
  return n;
}

export function setBook(data) { BOOK = data; }

// ---------------------------------------------------------------- worker glue
if (typeof self !== 'undefined' && typeof window === 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = e => {
    const msg = e.data;
    if (msg.type === 'book') { setBook(msg.data); return; }
    if (msg.type === 'search') {
      const res = think({ ...msg, onInfo: info => self.postMessage({ type: 'info', id: msg.id, ...info }) });
      self.postMessage({ type: 'bestmove', id: msg.id, ...res });
    }
  };
}
