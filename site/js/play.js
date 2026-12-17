import { $, Chess, esc, store, engineMove, LEVEL_NAMES, LEVEL_ELO, movesHtml, scoreText, evalPct, sanLine, addXp, confetti, toast, uciOf } from './core.js';
import { Board, glyph } from './board.js';

const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

// A game against the computer. Used by the Play page and by endgame practice.
// opts: { fen, color: 'w'|'b', level, goal: 'win'|'draw'|null, onEnd(result), coach }
export function mountGame(root, opts) {
  const startFen = opts.fen || new Chess().fen();
  const chess = new Chess(startFen);
  const userColor = opts.color || chess.turn();
  let level = opts.level || 3, thinking = false, over = false, token = 0, hintsUsed = 0;
  root.innerHTML = `
  <div class="play-layout">
    <div><div class="player-strip" id="pt"></div><div id="bd"></div><div class="player-strip" id="pb"></div></div>
    <div class="side">
      <div id="status" class="banner info">Your move</div>
      <div class="card">
        <div class="evalbar" id="eb"><i style="width:50%"></i></div>
        <div class="row small muted" id="einfo">Evaluation appears after the computer thinks.</div>
        <div class="ctrl" style="margin-top:10px">
          <button class="btn ghost sm" id="hint">💡 Hint</button>
          <button class="btn ghost sm" id="undo">↶ Take back</button>
          <button class="btn ghost sm" id="flip">⇅ Flip</button>
          <button class="btn ghost sm" id="resign">🏳 Resign</button>
        </div>
      </div>
      <div class="card"><div class="moves" id="mv"></div></div>
    </div>
  </div>`;
  const board = new Board($('#bd', root), { orientation: userColor === 'w' ? 'white' : 'black', movable: userColor === 'w' ? 'white' : 'black', onMove: userMove });
  const status = (txt, kind = 'info') => { const s = $('#status', root); s.className = 'banner ' + kind; s.innerHTML = txt; };
  function captured(color) {
    const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const now = { p: 0, n: 0, b: 0, r: 0, q: 0 };
    for (const row of chess.board()) for (const p of row) if (p && p.color === color && p.type !== 'k') now[p.type]++;
    let s = '', val = 0;
    for (const t of ['q', 'r', 'b', 'n', 'p']) { const n = Math.max(0, start[t] - now[t]); s += glyph(t).repeat(n); val += n * VALUES[t]; }
    return [s, val];
  }
  function strips() {
    const [capW, vW] = captured('b'), [capB, vB] = captured('w');
    const me = userColor === 'w', diffW = vW - vB;
    const you = `<span>🙂 You</span>`, cpu = `<span>🤖 ${LEVEL_NAMES[level]} <span class="muted small">${LEVEL_ELO[level]}</span></span>`;
    const lineW = `<span class="cap">${capW}${diffW > 0 ? ` +${diffW}` : ''}</span>`, lineB = `<span class="cap">${capB}${diffW < 0 ? ` +${-diffW}` : ''}</span>`;
    const top = board.orientation === 'white' ? 'b' : 'w';
    const who = c => (c === userColor ? you : cpu) + (c === 'w' ? lineW : lineB);
    $('#pt', root).innerHTML = who(top); $('#pb', root).innerHTML = who(top === 'w' ? 'b' : 'w');
  }
  function draw() {
    const hist = chess.history({ verbose: true });
    board.set(chess, hist[hist.length - 1]);
    board.arrows([]);
    const startPly = startFen.split(' ')[1] === 'b' ? 1 : 0;
    $('#mv', root).innerHTML = movesHtml(hist.map(m => m.san), hist.length, startPly);
    const cur = $('#mv .cur', root); if (cur) cur.scrollIntoView({ block: 'nearest' });
    strips();
  }
  function checkEnd() {
    if (!chess.isGameOver()) return false;
    over = true; board.setMovable(null);
    let result, text;
    if (chess.isCheckmate()) {
      const winner = chess.turn() === 'w' ? 'b' : 'w';
      result = winner === userColor ? 'win' : 'loss';
      text = result === 'win' ? '🏆 Checkmate! You win!' : '😵 Checkmate. The computer wins this time.';
    } else {
      result = 'draw';
      text = '🤝 Draw' + (chess.isStalemate() ? ' by stalemate' : chess.isThreefoldRepetition() ? ' by repetition' : chess.isInsufficientMaterial() ? ' (not enough material to mate)' : ' (50-move rule)');
    }
    finish(result, text);
    return true;
  }
  function finish(result, text) {
    over = true; board.setMovable(null);
    const goalMet = opts.goal ? (opts.goal === 'win' ? result === 'win' : result !== 'loss') : result === 'win';
    status(text + (opts.goal ? (goalMet ? ' Goal reached!' : ' Goal not reached, try again.') : ''), goalMet ? 'good' : result === 'draw' ? 'sun' : 'bad');
    if (goalMet) { confetti(); addXp(opts.goal ? 25 : 10 * level, opts.goal ? 'Endgame mastered' : `Beat ${LEVEL_NAMES[level]}`); }
    if (opts.onEnd) opts.onEnd(result, goalMet);
    if (!opts.goal && result === 'win') {
      const best = store.get('bestLevelBeaten', 0);
      if (level > best) store.set('bestLevelBeaten', level);
    }
  }
  function userMove(from, to, promo) {
    if (thinking || over) return;
    const m = chess.move({ from, to, promotion: promo || 'q' });
    if (!m) return;
    draw();
    if (!checkEnd()) cpuMove();
  }
  async function cpuMove() {
    thinking = true; board.setMovable(null);
    status('🤖 Thinking…');
    const my = ++token;
    const hist = chess.history({ verbose: true }).map(uciOf);
    const turn = chess.turn();
    const res = await engineMove({ fen: startFen, moves: hist, level, useBook: !opts.goal });
    if (my !== token || over) return;
    thinking = false;
    if (res.move) {
      chess.move({ from: res.move.slice(0, 2), to: res.move.slice(2, 4), promotion: res.move[4] });
      if (!res.fromBook && res.depth) {
        $('#eb i', root).style.width = evalPct(res.score, turn) + '%';
        $('#einfo', root).innerHTML = `Computer thinks: <b>${scoreText(res.score, turn)}</b> (depth ${res.depth})`;
      } else if (res.fromBook) $('#einfo', root).innerHTML = '📖 Book move: played by top players in this position.';
    }
    draw();
    if (!checkEnd()) { board.setMovable(userColor === 'w' ? 'white' : 'black'); status(chess.inCheck() ? '⚠️ Check! Your move.' : 'Your move', chess.inCheck() ? 'bad' : 'info'); }
  }
  $('#hint', root).onclick = async () => {
    if (thinking || over || chess.turn() !== userColor) return;
    status('💡 Looking for a good move…');
    hintsUsed++;
    const res = await engineMove({ fen: chess.fen(), level: 6, movetime: 900, useBook: false });
    if (!res.move || over) return;
    board.arrows([[res.move.slice(0, 2), res.move.slice(2, 4), '#2f9bff']]);
    status(`💡 Try <b>${esc(sanLine(chess.fen(), [res.move])[0])}</b>`, 'info');
  };
  $('#undo', root).onclick = () => {
    if (thinking || chess.history().length === 0) return;
    token++; thinking = false; over = false;
    chess.undo();
    if (chess.turn() !== userColor && chess.history().length) chess.undo();
    if (chess.turn() !== userColor) { draw(); cpuMove(); return; }
    board.setMovable(userColor === 'w' ? 'white' : 'black'); draw(); status('Your move');
  };
  $('#flip', root).onclick = () => { board.flip(); strips(); };
  $('#resign', root).onclick = () => { if (!over) { token++; thinking = false; finish('loss', '🏳 You resigned.'); } };
  draw();
  if (chess.turn() !== userColor) cpuMove(); else status(opts.goal ? `🎯 Goal: ${opts.goal === 'win' ? 'win' : 'hold the draw'}. Your move.` : 'Your move');
  return {
    setLevel(l) { level = l; strips(); },
    destroy() { token++; over = true; },
  };
}

export async function view(app, sub, params) {
  let level = store.get('playLevel', 3), color = store.get('playColor', 'w');
  const fen = params?.get?.('fen');
  app.innerHTML = `
  <div class="row" style="justify-content:space-between;margin-bottom:12px">
    <h1 style="margin:0">Play the computer</h1>
    <div class="row">
      <div class="seg" id="col"><button data-v="w">⚪ White</button><button data-v="b">⚫ Black</button><button data-v="r">🎲 Random</button></div>
      <button class="btn pink" id="new">New game</button>
    </div>
  </div>
  <details class="card" id="lvbox" style="margin-bottom:16px" ${matchMedia('(max-width: 600px)').matches ? '' : 'open'}>
    <summary class="row" style="justify-content:space-between;cursor:pointer"><b>Level: <span id="lvname"></span></b><span class="muted small" id="lvdesc"></span></summary>
    <div class="seg" id="lv" style="margin-top:8px;width:100%">${LEVEL_NAMES.slice(1).map((n, i) => `<button data-v="${i + 1}">${i + 1}. ${n}</button>`).join('')}</div>
  </details>
  <div id="game"></div>`;
  const desc = ['', 'Makes big mistakes: perfect for your very first games.', 'Sees simple captures. Good for beginners.', 'Plays sensible moves, sometimes slips.',
    'A solid club player.', 'Strong club player: punishes loose pieces.', 'Expert strength, deep tactics.', 'Very strong, uses the master opening book.', 'Full strength with the longest thinking time.'];
  let game = null;
  const mark = () => {
    $('#lv').querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.v === level));
    $('#col').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === color));
    $('#lvdesc').textContent = `${LEVEL_ELO[level]} · ${desc[level]}`;
    $('#lvname').textContent = LEVEL_NAMES[level];
  };
  const start = () => {
    if (game) game.destroy();
    const c = color === 'r' ? (Math.random() < .5 ? 'w' : 'b') : color;
    game = mountGame($('#game'), { level, color: fen ? undefined : c, fen });
  };
  $('#lv').onclick = e => { const b = e.target.closest('button'); if (!b) return; level = +b.dataset.v; store.set('playLevel', level); mark(); if (game) game.setLevel(level); };
  $('#col').onclick = e => { const b = e.target.closest('button'); if (!b) return; color = b.dataset.v; store.set('playColor', color); mark(); };
  $('#new').onclick = start;
  mark(); start();
  return () => game && game.destroy();
}
