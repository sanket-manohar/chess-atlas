import { $, Chess, esc, load, store, addXp, confetti, toast, sanLine } from './core.js';
import { Board } from './board.js';

export const THEME_NAMES = {
  mateIn1: 'Mate in 1', mateIn2: 'Mate in 2', mateIn3: 'Mate in 3', mateIn4: 'Mate in 4', mateIn5: 'Mate in 5+',
  fork: 'Fork', pin: 'Pin', skewer: 'Skewer', discoveredAttack: 'Discovered attack', doubleCheck: 'Double check',
  backRankMate: 'Back-rank mate', smotheredMate: 'Smothered mate', hangingPiece: 'Hanging piece', trappedPiece: 'Trapped piece',
  capturingDefender: 'Remove the defender', deflection: 'Deflection', attraction: 'Decoy', interference: 'Interference',
  intermezzo: 'In-between move', sacrifice: 'Sacrifice', quietMove: 'Quiet move', zugzwang: 'Zugzwang', xRayAttack: 'X-ray',
  promotion: 'Promotion', underPromotion: 'Under-promotion', advancedPawn: 'Advanced pawn', kingsideAttack: 'Kingside attack',
  queensideAttack: 'Queenside attack', defensiveMove: 'Defensive move', endgame: 'Endgame', middlegame: 'Middlegame', opening: 'Opening',
  rookEndgame: 'Rook endgame', pawnEndgame: 'Pawn endgame', queenEndgame: 'Queen endgame', bishopEndgame: 'Bishop endgame', knightEndgame: 'Knight endgame',
  anastasiaMate: "Anastasia's mate", arabianMate: 'Arabian mate', bodenMate: "Boden's mate", hookMate: 'Hook mate', dovetailMate: 'Dovetail mate',
  doubleBishopMate: 'Double bishop mate', exposedKing: 'Exposed king', attackingF2F7: 'Attack on f2/f7', clearance: 'Clearance',
  short: 'Short (2 moves)', long: 'Long (3 moves)', veryLong: 'Very long (4+ moves)', oneMove: 'One move', crushing: 'Crushing', advantage: 'Advantage', equality: 'Equality', mate: 'Checkmate',
};
export const themeName = t => THEME_NAMES[t] || t.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());

let ALL = null;
export async function allPuzzles() {
  if (!ALL) {
    const data = await load('puzzles.json');
    ALL = Object.values(data.bands || {}).flat().sort((a, b) => a.rating - b.rating);
  }
  return ALL;
}

// Solve one puzzle. Lichess format: the first move is the opponent's; then the learner moves.
export function mountPuzzle(root, pz, { onDone, showRating = true } = {}) {
  const chess = new Chess(pz.fen);
  let idx = 0, failed = false, finished = false;
  root.innerHTML = `
  <div class="play-layout">
    <div><div id="pbd"></div></div>
    <div class="side">
      <div id="pst" class="banner info">Get ready…</div>
      <div class="card">
        ${showRating ? `<div class="row" style="justify-content:space-between"><b>Puzzle rating ${pz.rating}</b><span class="muted small">${pz.plays?.toLocaleString?.() || ''} plays</span></div>` : ''}
        <div class="row small" style="margin:8px 0;gap:6px">${(pz.themes || []).filter(t => THEME_NAMES[t] && !['short', 'long', 'veryLong', 'oneMove', 'crushing', 'advantage', 'middlegame', 'endgame', 'opening'].includes(t)).slice(0, 4).map(t => `<span class="pill b" data-th style="display:none">${esc(themeName(t))}</span>`).join('')}</div>
        <div class="ctrl"><button class="btn ghost sm" id="phint">💡 Hint</button><button class="btn ghost sm" id="psol">👁 Solution</button>
          ${pz.source ? `<a class="btn ghost sm" href="${esc(pz.source)}" target="_blank" rel="noopener">↗ Game</a>` : ''}</div>
      </div>
    </div>
  </div>`;
  const status = (t, k = 'info') => { const s = $('#pst', root); s.className = 'banner ' + k; s.innerHTML = t; };
  const board = new Board($('#pbd', root), { movable: null, onMove: userMove });
  const first = pz.moves[0];
  const userColor = chess.turn() === 'w' ? 'b' : 'w';
  board.setOrientation(userColor === 'w' ? 'white' : 'black');
  board.set(chess);
  const play = u => chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  const timer = setTimeout(() => {
    const m = play(first); idx = 1; board.set(chess, m);
    board.setMovable(userColor === 'w' ? 'white' : 'black');
    status(`${userColor === 'w' ? '⚪ White' : '⚫ Black'} to move: find the best move!`);
  }, 650);
  function revealThemes() { root.querySelectorAll('[data-th]').forEach(e => { e.style.display = ''; }); }
  function done(success) {
    if (finished) return; finished = true;
    board.setMovable(null); revealThemes();
    if (success && !failed) { status('🎉 Solved!', 'good'); }
    else status('✔ Puzzle complete. Study the idea and try the next one.', 'sun');
    onDone && onDone(success && !failed);
  }
  function userMove(from, to, promo) {
    if (finished) return;
    const expected = pz.moves[idx];
    const attempt = from + to + (promo || '');
    const tmp = new Chess(chess.fen());
    const tm = tmp.move({ from, to, promotion: promo || 'q' });
    if (!tm) return;
    const correct = attempt === expected || (expected.length === 5 && attempt + 'q' === expected) || (tmp.isCheckmate());
    if (!correct) {
      failed = true;
      board.mark({ [to]: 'no' });
      status('❌ Not quite. Try again!', 'bad');
      setTimeout(() => board.mark({}), 700);
      return;
    }
    const m = play(tm.from + tm.to + (tm.promotion || ''));
    idx++;
    board.set(chess, m); board.mark({ [m.to]: 'ok' });
    if (idx >= pz.moves.length || chess.isCheckmate()) return done(true);
    status('✅ Good! Keep going…', 'good');
    board.setMovable(null);
    setTimeout(() => {
      const r = play(pz.moves[idx]); idx++;
      board.set(chess, r); board.mark({});
      board.setMovable(userColor === 'w' ? 'white' : 'black');
      status('Your move again: what is the best follow-up?');
    }, 450);
  }
  $('#phint', root).onclick = () => {
    if (finished || idx === 0) return;
    failed = true;
    board.mark({ [pz.moves[idx].slice(0, 2)]: 'hint' });
    status('💡 Move the highlighted piece.', 'info');
  };
  $('#psol', root).onclick = () => {
    if (finished || idx === 0) return;
    failed = true; board.setMovable(null);
    const rest = pz.moves.slice(idx);
    status(`Solution: <b>${esc(sanLine(chess.fen(), rest).join(' '))}</b>`, 'sun');
    let k = 0;
    const step = () => {
      if (k >= rest.length) return done(false);
      const m = play(rest[k++]); idx++; board.set(chess, m);
      setTimeout(step, 700);
    };
    step();
  };
  return () => clearTimeout(timer);
}

function newRating(r, pr, win) {
  const exp = 1 / (1 + 10 ** ((pr - r) / 400));
  return Math.max(400, Math.round(r + 28 * ((win ? 1 : 0) - exp)));
}

export async function view(app, sub, params) {
  const list = await allPuzzles();
  if (!list.length) { app.innerHTML = '<div class="card empty"><h2>Puzzles are being prepared</h2><p>The puzzle set is downloaded by the weekly database update. Check back soon!</p></div>'; return; }
  const mode = sub || 'rated';
  const theme = params?.get?.('theme') || '';
  const themes = {};
  for (const p of list) for (const t of p.themes) themes[t] = (themes[t] || 0) + 1;
  app.innerHTML = `
  <div class="row" style="justify-content:space-between;margin-bottom:12px">
    <h1 style="margin:0">Puzzles</h1>
    <div class="seg" id="modes">
      <button data-m="rated">⭐ Rated</button><button data-m="themes">🏷 Themes</button>
      <button data-m="rush">⏱ Rush</button><button data-m="streak">🔥 Streak</button>
    </div>
  </div>
  <div id="pz"></div>`;
  $('#modes').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
  $('#modes').onclick = e => { const b = e.target.closest('button'); if (b) location.hash = '#/puzzles/' + b.dataset.m; };
  const root = $('#pz');
  let stopper = null;
  const seen = new Set(store.get('puzzlesSeen', []));
  const remember = id => { seen.add(id); store.set('puzzlesSeen', [...seen].slice(-3000)); };
  const near = (target, filter = () => true) => {
    const pool = list.filter(p => !seen.has(p.id) && filter(p));
    const src = pool.length ? pool : list.filter(filter);
    src.sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target));
    const top = src.slice(0, 12);
    return top[Math.floor(Math.random() * top.length)];
  };

  if (mode === 'rated') {
    const next = () => {
      const rating = store.get('puzzleRating', 800);
      const pz = near(rating);
      const holder = document.createElement('div');
      root.innerHTML = `<div class="row" style="margin-bottom:10px"><span class="pill o">Your rating: ${rating}</span><span class="pill g">Solved: ${store.get('puzzlesSolved', 0)}</span></div>`;
      root.appendChild(holder);
      stopper && stopper();
      stopper = mountPuzzle(holder, pz, {
        onDone: ok => {
          remember(pz.id);
          const nr = newRating(rating, pz.rating, ok);
          store.set('puzzleRating', nr);
          if (ok) { store.set('puzzlesSolved', store.get('puzzlesSolved', 0) + 1); addXp(5 + Math.round(pz.rating / 300), 'Puzzle solved'); }
          const nb = document.createElement('div');
          nb.className = 'row'; nb.style.marginTop = '12px';
          nb.innerHTML = `<span class="pill ${ok ? 'g' : 'r'}">Rating ${rating} → ${nr}</span><button class="btn">Next puzzle →</button>`;
          holder.querySelector('.side').appendChild(nb);
          nb.querySelector('button').onclick = next;
        },
      });
    };
    next();
  } else if (mode === 'themes') {
    const order = Object.keys(THEME_NAMES).filter(t => themes[t]);
    if (!theme) {
      root.innerHTML = `<p class="muted">Pick a theme. Puzzles start easy and get harder as you solve them.</p><div class="grid g4">${order.map(t => {
        const done = store.get('themeProgress', {})[t] || 0;
        return `<a class="ltile" href="#/puzzles/themes?theme=${t}"><b>${esc(themeName(t))}</b><div class="small muted">${themes[t]} puzzles · ${done} solved</div></a>`;
      }).join('')}</div>`;
    } else {
      const pool = list.filter(p => p.themes.includes(theme));
      const next = () => {
        const prog = store.get('themeProgress', {});
        const i = Math.min(prog[theme] || 0, pool.length - 1);
        const pz = pool[i];
        root.innerHTML = `<div class="row" style="margin-bottom:10px"><a href="#/puzzles/themes" class="small">← Themes</a><span class="pill b">${esc(themeName(theme))}</span><span class="pill">${i + 1} / ${pool.length}</span></div><div id="h"></div>`;
        stopper && stopper();
        stopper = mountPuzzle($('#h', root), pz, {
          onDone: ok => {
            const pr = store.get('themeProgress', {});
            if (ok) { pr[theme] = (pr[theme] || 0) + 1; store.set('themeProgress', pr); addXp(5, themeName(theme)); }
            const nb = document.createElement('div'); nb.className = 'row'; nb.style.marginTop = '12px';
            nb.innerHTML = `<button class="btn">${ok ? 'Next puzzle →' : 'Try another →'}</button>`;
            root.querySelector('.side').appendChild(nb);
            nb.querySelector('button').onclick = () => { if (!ok) { const p2 = store.get('themeProgress', {}); p2[theme] = (p2[theme] || 0) + 1; store.set('themeProgress', p2); } next(); };
          },
        });
      };
      next();
    }
  } else {
    // rush (3 minutes, 3 lives) and streak (one life), difficulty rises with every solve
    const rush = mode === 'rush';
    let score = 0, lives = rush ? 3 : 1, target = 600, endAt = Date.now() + 180000, tick = null, active = false;
    const best = store.get(rush ? 'rushBest' : 'streakBest', 0);
    root.innerHTML = `<div class="card empty"><div class="bigscore">${rush ? '⏱ Puzzle Rush' : '🔥 Puzzle Streak'}</div>
      <p>${rush ? 'Solve as many as you can in 3 minutes. Three mistakes and you are out.' : 'Solve puzzles in a row. Each one is harder. One mistake ends the streak.'}</p>
      <p><b>Your best: ${best}</b></p><button class="btn pink" id="go">Start</button></div>`;
    const end = () => {
      active = false; clearInterval(tick); stopper && stopper();
      const key = rush ? 'rushBest' : 'streakBest';
      const nb = score > store.get(key, 0);
      if (nb) { store.set(key, score); confetti(); }
      addXp(score * 3, rush ? 'Puzzle Rush' : 'Puzzle Streak');
      root.innerHTML = `<div class="card empty"><div class="bigscore">${score}</div><p>${nb ? '🏆 New personal best!' : 'Well played!'}</p><button class="btn pink" id="again">Play again</button></div>`;
      $('#again', root).onclick = () => view(app, sub, params);
    };
    const next = () => {
      if (!active) return;
      const pz = near(target);
      root.innerHTML = `<div class="row" style="margin-bottom:10px"><span class="pill o bigscore" style="font-size:20px">Score ${score}</span><span class="pill r">${'❤️'.repeat(lives)}</span>${rush ? '<span class="pill b" id="clock"></span>' : ''}</div><div id="h"></div>`;
      stopper && stopper();
      stopper = mountPuzzle($('#h', root), pz, {
        showRating: false,
        onDone: ok => {
          remember(pz.id);
          if (ok) { score++; target += rush ? 60 : 80; setTimeout(next, 500); }
          else { lives--; if (lives <= 0) setTimeout(end, 900); else setTimeout(next, 900); }
        },
      });
    };
    $('#go', root).onclick = () => {
      active = true; next();
      if (rush) tick = setInterval(() => {
        const left = Math.max(0, endAt - Date.now());
        const c = $('#clock', root); if (c) c.textContent = `${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
        if (!left) end();
      }, 250);
      if (rush) endAt = Date.now() + 180000;
    };
    return () => { active = false; clearInterval(tick); stopper && stopper(); };
  }
  return () => stopper && stopper();
}
