// Interactive chessboard: click or drag to move, legal-move dots, arrows, promotion picker.
const GLYPH = { k: '\u265A', q: '\u265B', r: '\u265C', b: '\u265D', n: '\u265E', p: '\u265F' };
const VS = '\uFE0E'; // force text (not emoji) presentation
const FILES = 'abcdefgh';

export function glyph(type) { return GLYPH[type] + VS; }

export class Board {
  constructor(el, opts = {}) {
    this.el = el;
    this.opts = opts;
    this.orientation = opts.orientation || 'white';
    this.movable = opts.movable ?? null;     // 'white' | 'black' | 'both' | null
    this.game = null;                         // chess.js instance for legal moves
    this.lastMove = null;
    this.marks = {};
    this.arrowList = [];
    this.selected = null;
    el.classList.add('board-wrap');
    el.innerHTML = '<div class="board"></div><svg class="arrows" viewBox="0 0 800 800"></svg>';
    this.boardEl = el.querySelector('.board');
    this.svg = el.querySelector('.arrows');
    this.boardEl.addEventListener('pointerdown', e => this.down(e));
    this.render();
  }
  set(game, lastMove = null) { this.game = game; this.lastMove = lastMove; this.selected = null; this.render(); }
  setOrientation(o) { this.orientation = o; this.render(); }
  flip() { this.setOrientation(this.orientation === 'white' ? 'black' : 'white'); }
  setMovable(m) { this.movable = m; this.selected = null; this.render(); }
  mark(map) { this.marks = map || {}; this.render(); }
  arrows(list) { this.arrowList = list || []; this.drawArrows(); }

  squares() {
    const out = [];
    for (let i = 0; i < 64; i++) {
      const r = Math.floor(i / 8), f = i % 8;
      const file = this.orientation === 'white' ? f : 7 - f;
      const rank = this.orientation === 'white' ? 7 - r : r;
      out.push(FILES[file] + (rank + 1));
    }
    return out;
  }
  render() {
    const g = this.game;
    const dests = new Set();
    if (this.selected && g) for (const m of g.moves({ square: this.selected, verbose: true })) dests.add(m.to);
    let checkSq = null;
    if (g && g.inCheck()) {
      const turn = g.turn();
      for (const row of g.board()) for (const p of row) if (p && p.type === 'k' && p.color === turn) checkSq = p.square;
    }
    const html = [];
    const sqs = this.squares();
    sqs.forEach((sq, i) => {
      const f = FILES.indexOf(sq[0]), r = +sq[1] - 1;
      const light = (f + r) % 2 === 1;
      const cls = ['sq', light ? 'l' : 'd'];
      if (this.lastMove && (this.lastMove.from === sq || this.lastMove.to === sq)) cls.push('last');
      if (this.selected === sq) cls.push('sel');
      if (checkSq === sq) cls.push('check');
      if (this.marks[sq]) cls.push(this.marks[sq]);
      const p = g ? g.get(sq) : null;
      let inner = '';
      if (p) inner += `<span class="pc ${p.color}" data-sq="${sq}">${glyph(p.type)}</span>`;
      if (dests.has(sq)) inner += p ? '<i class="ring"></i>' : '<i class="dot"></i>';
      const col = i % 8, row = Math.floor(i / 8);
      if (row === 7) inner += `<span class="coord f">${sq[0]}</span>`;
      if (col === 0) inner += `<span class="coord r">${sq[1]}</span>`;
      html.push(`<div class="${cls.join(' ')}" data-sq="${sq}">${inner}</div>`);
    });
    this.boardEl.innerHTML = html.join('');
    this.drawArrows();
  }
  center(sq) {
    let f = FILES.indexOf(sq[0]), r = +sq[1] - 1;
    if (this.orientation === 'black') { f = 7 - f; r = 7 - r; }
    return [f * 100 + 50, (7 - r) * 100 + 50];
  }
  drawArrows() {
    const parts = ['<defs>'];
    const colors = {};
    this.arrowList.forEach(([, , c = '#12c8a0']) => { colors[c] = 1; });
    Object.keys(colors).forEach((c, i) => {
      parts.push(`<marker id="ah${i}" markerWidth="4" markerHeight="4" refX="2" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 z" fill="${c}"/></marker>`);
      colors[c] = i;
    });
    parts.push('</defs>');
    for (const [from, to, c = '#12c8a0'] of this.arrowList) {
      const [x1, y1] = this.center(from), [x2, y2] = this.center(to);
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      const ex = x2 - dx / len * 34, ey = y2 - dy / len * 34;
      parts.push(`<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="${c}" stroke-width="20" stroke-linecap="round" opacity=".85" marker-end="url(#ah${colors[c]})"/>`);
    }
    this.svg.innerHTML = parts.join('');
  }
  canMove(sq) {
    if (!this.game || !this.movable) return false;
    const p = this.game.get(sq);
    if (!p || p.color !== this.game.turn()) return false;
    return this.movable === 'both' || this.movable[0] === p.color;
  }
  sqAt(x, y) {
    const r = this.boardEl.getBoundingClientRect();
    if (x < r.left || y < r.top || x >= r.right || y >= r.bottom) return null;
    const i = Math.floor((y - r.top) / (r.height / 8)) * 8 + Math.floor((x - r.left) / (r.width / 8));
    return this.squares()[i];
  }
  down(e) {
    const sq = this.sqAt(e.clientX, e.clientY);
    if (!sq) return;
    if (this.opts.onSquare) this.opts.onSquare(sq);
    if (this.selected && this.selected !== sq) {
      const ok = this.game.moves({ square: this.selected, verbose: true }).some(m => m.to === sq);
      if (ok) { this.tryMove(this.selected, sq); return; }
    }
    if (!this.canMove(sq)) { this.selected = null; this.render(); return; }
    e.preventDefault();
    this.selected = sq; this.render();
    const pieceEl = this.boardEl.querySelector(`.pc[data-sq="${sq}"]`);
    if (!pieceEl) return;
    const ghost = pieceEl.cloneNode(true);
    ghost.classList.add('drag');
    ghost.style.fontSize = getComputedStyle(pieceEl).fontSize;
    let dragging = false;
    const sx = e.clientX, sy = e.clientY;
    const move = ev => {
      if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6) {
        dragging = true; document.body.appendChild(ghost); pieceEl.classList.add('ghost');
      }
      if (dragging) { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; }
    };
    const up = ev => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      if (!dragging) return;
      ghost.remove(); pieceEl.classList.remove('ghost');
      const to = this.sqAt(ev.clientX, ev.clientY);
      if (to && to !== sq && this.game.moves({ square: sq, verbose: true }).some(m => m.to === to)) this.tryMove(sq, to);
      else this.render();
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  }
  async tryMove(from, to) {
    const cands = this.game.moves({ square: from, verbose: true }).filter(m => m.to === to);
    if (!cands.length) return;
    let promo;
    if (cands.some(m => m.promotion)) promo = await this.askPromotion(this.game.get(from).color);
    this.selected = null;
    if (this.opts.onMove) this.opts.onMove(from, to, promo);
    this.render();
  }
  askPromotion(color) {
    return new Promise(res => {
      const d = document.createElement('div');
      d.className = 'promo';
      d.innerHTML = '<div>' + ['q', 'r', 'b', 'n'].map(t => `<button data-t="${t}"><span class="pc ${color}">${glyph(t)}</span></button>`).join('') + '</div>';
      d.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; d.remove(); res(b.dataset.t); });
      this.el.appendChild(d);
    });
  }
}
