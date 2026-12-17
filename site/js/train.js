import { $, Chess, esc, load, store, addXp, confetti, sanLine, movesHtml, toast } from './core.js';
import { Board } from './board.js';
import { lineTrainer } from './learn.js';
import { mountGame } from './play.js';

export async function view(app, sub, rest, params) {
  if (rest instanceof URLSearchParams) { params = rest; }
  if (!sub) return hub(app);
  if (sub === 'openings') return openingTrainer(app, params);
  if (sub === 'guess') return guessTrainer(app, params);
  if (sub === 'endgames') return endgames(app);
  if (sub === 'coords') return coords(app);
  throw new Error('Unknown training mode');
}

function hub(app) {
  app.innerHTML = `<h1>Training</h1><p class="muted">Short, focused drills. Do a few every day and watch your rating climb.</p>
  <div class="grid g3">
    <a class="tile t1" href="#/train/openings"><span class="ico">📖</span><h3>Opening trainer</h3><p>Play the main lines from memory. White or Black, beginner to advanced.</p></a>
    <a class="tile t4" href="#/train/guess"><span class="ico">🎯</span><h3>Guess the move</h3><p>Step into a grandmaster's shoes and predict every move of a real game.</p></a>
    <a class="tile t3" href="#/train/endgames"><span class="ico">♔</span><h3>Endgame practice</h3><p>Convert winning positions against the computer: from queen mate to bishop and knight.</p></a>
    <a class="tile t2" href="#/train/coords"><span class="ico">🔤</span><h3>Board vision</h3><p>Find squares fast. The skill behind reading and writing chess.</p></a>
    <a class="tile t5" href="#/puzzles/themes?theme=mateIn2"><span class="ico">♛</span><h3>Checkmate drills</h3><p>Mate in 1, 2 and 3: train your attacking eye.</p></a>
    <a class="tile t6" href="#/puzzles/rush"><span class="ico">⏱</span><h3>Puzzle Rush</h3><p>Three minutes. How many can you solve?</p></a>
  </div>`;
}

async function openingTrainer(app, params) {
  const data = await load('openings.json');
  const family = params?.get('family');
  const lineParam = params?.get('line');
  let color = store.get('trainColor', 'w');
  const curated = data.families.filter(f => f.curated);
  const pickLine = () => {
    const pool = data.lines.filter(l => (!family || l[3] === family) && l[2].split(' ').length >= 4);
    const l = pool[Math.floor(Math.random() * pool.length)];
    return { name: l[1], uci: l[2].split(' '), eco: l[0] };
  };
  let line = lineParam ? { name: params.get('name') || 'Selected line', uci: lineParam.split(' ') } : family ? pickLine() : null;
  app.innerHTML = `<a href="#/train" class="small">← Training</a><h1 style="margin-top:8px">Opening trainer</h1>
  <div class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between">
    <select id="fam" style="min-width:240px"><option value="">Choose an opening…</option>${data.families.map(f => `<option value="${f.slug}" ${f.slug === family ? 'selected' : ''}>${f.curated ? '★ ' : ''}${esc(f.family)}</option>`).join('')}</select>
    <div class="seg" id="col"><button data-v="w">Play as White</button><button data-v="b">Play as Black</button></div>
    <button class="btn sun" id="rnd">🎲 Another line</button></div></div>
  <div id="area"></div>`;
  const mark = () => $('#col').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === color));
  const start = () => {
    const area = $('#area');
    if (!line) {
      area.innerHTML = `<p class="muted">Pick an opening above, or start with one of the essentials:</p><div class="grid g4">${curated.map(f => `<a class="ltile" href="#/train/openings?family=${f.slug}"><b>${esc(f.family)}</b><div class="small muted">${f.eco[0]}…</div></a>`).join('')}</div>`;
      return;
    }
    const g = new Chess();
    let moves = line.uci.slice();
    if (color === 'b') { const m = moves.shift(); g.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }); }
    if (moves.length % 2 === 0) moves = moves.slice(0, -1); // finish on the learner's move
    if (!moves.length) { line = pickLine(); return start(); }
    const sans = sanLine(undefined, line.uci);
    area.innerHTML = `<div class="play-layout"><div id="lt"></div><div class="side"><div class="card"><h3>${esc(line.name)}</h3>
      <details class="more"><summary>Show the moves</summary><div class="moves" style="margin-top:8px">${movesHtml(sans, 0)}</div></details>
      <p class="small muted" style="margin-top:10px">Play the book moves for ${color === 'w' ? 'White' : 'Black'}. After two wrong tries the right piece is highlighted.</p>
      <div class="row"><span class="pill g">Lines mastered: ${store.get('linesTrained', 0)}</span></div></div></div></div>`;
    lineTrainer($('#lt'), { fen: g.fen(), line: moves, goal: `${line.name}: play it as ${color === 'w' ? 'White' : 'Black'}`, orientation: color === 'w' ? 'white' : 'black',
      onSolved: mistakes => { store.set('linesTrained', store.get('linesTrained', 0) + 1); addXp(mistakes ? 4 : 8, 'Opening line'); if (!mistakes) confetti(30); } });
  };
  $('#fam').onchange = e => { location.hash = `#/train/openings?family=${e.target.value}`; };
  $('#col').onclick = e => { const b = e.target.closest('button'); if (!b) return; color = b.dataset.v; store.set('trainColor', color); mark(); start(); };
  $('#rnd').onclick = () => { line = pickLine(); start(); };
  mark(); start();
}

async function guessTrainer(app, params) {
  const plist = await load('players.json');
  let slug = params?.get('player');
  const withGames = plist.filter(p => p.games > 0);
  if (!withGames.length) { app.innerHTML = '<div class="card empty"><h2>No games yet</h2><p>Games are added by the weekly database update.</p></div>'; return; }
  if (!slug) slug = withGames[Math.floor(Math.random() * Math.min(50, withGames.length))].slug;
  const { profile, games } = await load(`players/${slug}.json`);
  const good = games.filter(g => g.plies >= 30 && g.result !== '*');
  const gid = params?.get('game');
  const game = good.find(g => g.id === gid) || good[Math.floor(Math.random() * good.length)] || games[0];
  const fide = profile.fide_id;
  const side = game.black_fide === fide ? 'b' : game.white_fide === fide ? 'w' : (game.black.includes(profile.name.split(' ').pop()) ? 'b' : 'w');
  const uci = game.moves.split(' ');
  const sans = sanLine(undefined, uci);
  app.innerHTML = `<a href="#/train" class="small">← Training</a>
  <h1 style="margin-top:8px">Guess the move</h1>
  <p class="muted">You are <b>${esc(profile.name)}</b> (${side === 'w' ? 'White' : 'Black'}) in ${esc(game.white)} – ${esc(game.black)}, ${esc(game.event)} ${esc(game.date)}. Predict each move. 3 points for the exact move.</p>
  <div class="play-layout"><div><div id="bd"></div></div>
    <div class="side"><div id="st" class="banner info">Your guess?</div>
      <div class="card"><div class="row" style="justify-content:space-between"><span class="bigscore" id="sc">0</span><span class="muted" id="cnt"></span></div>
        <div class="ctrl" style="margin-top:8px"><button class="btn ghost sm" id="skip">Show the move</button><a class="btn sun sm" href="#/train/guess?player=${slug}">Another game</a><a class="btn ghost sm" href="#/train/guess">Another player</a></div></div>
      <div class="card"><div class="moves" id="mv"></div></div></div></div>`;
  const chess = new Chess();
  let ply = 0, score = 0, right = 0, asked = 0, tries = 0;
  const board = new Board($('#bd'), { orientation: side === 'w' ? 'white' : 'black', movable: null, onMove: guess });
  const st = (t, k = 'info') => { $('#st').className = 'banner ' + k; $('#st').innerHTML = t; };
  const advance = () => {
    const u = uci[ply];
    const m = chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); ply++;
    board.set(chess, m);
    $('#mv').innerHTML = movesHtml(sans.slice(0, ply), ply);
    const c = $('#mv .cur'); if (c) c.scrollIntoView({ block: 'nearest' });
  };
  const step = () => {
    while (ply < uci.length && chess.turn() !== side) advance();
    if (ply >= uci.length) {
      board.setMovable(null);
      const pct = asked ? Math.round(right / asked * 100) : 0;
      st(`🏁 Game over (${esc(game.result)}). You matched ${right} of ${asked} moves (${pct}%).`, 'good');
      addXp(score, 'Guess the move'); if (pct >= 50) confetti();
      return;
    }
    tries = 0; asked++;
    board.setMovable(side === 'w' ? 'white' : 'black');
    $('#cnt').textContent = `${right}/${asked - 1} matched`;
    st('Your guess?');
  };
  function guess(from, to, promo) {
    const exp = uci[ply];
    const u = from + to + (promo || (exp.length === 5 ? exp[4] : ''));
    if (u === exp) {
      score += tries ? 1 : 3; right += tries ? 0 : 1; $('#sc').textContent = score;
      st(tries ? '✅ Got it on the second try (+1)' : `🎯 Exactly what ${esc(profile.name.split(' ').pop())} played! (+3)`, 'good');
      advance(); board.setMovable(null); setTimeout(step, 600);
    } else if (++tries < 2) {
      board.mark({ [to]: 'no' }); setTimeout(() => board.mark({}), 600);
      st('Not the game move. One more try!', 'bad');
    } else reveal();
  }
  const reveal = () => {
    const exp = uci[ply];
    st(`The game move was <b>${esc(sans[ply])}</b>.`, 'sun');
    board.arrows([[exp.slice(0, 2), exp.slice(2, 4), '#ffb400']]);
    board.setMovable(null);
    setTimeout(() => { board.arrows([]); advance(); step(); }, 1100);
  };
  $('#skip').onclick = () => { if (ply < uci.length && chess.turn() === side) reveal(); };
  board.set(chess); step();
}

async function endgames(app) {
  const lessons = await load('lessons.json');
  const items = lessons.filter(l => l.section === 'endgames').flatMap(l => (l.practice || []).filter(p => p.task === 'win' || p.task === 'draw').map(p => ({ ...p, title: l.title, level: l.level })));
  app.innerHTML = `<a href="#/train" class="small">← Training</a><h1 style="margin-top:8px">Endgame practice</h1>
  <p class="muted">The computer defends at full strength. Reach the goal to earn XP.</p>
  <div class="grid g3" id="eg-list">${items.map((it, i) => `<button class="ltile" style="text-align:left;cursor:pointer;font:inherit" data-i="${i}"><span class="level lv-${it.level}">${esc(it.level)}</span><h3 style="margin:8px 0 4px">${esc(it.title)}</h3><div class="small muted">${esc(it.goal)}</div></button>`).join('')}</div>
  <div id="eg" style="margin-top:20px"></div>`;
  let game = null;
  $('#eg-list').onclick = e => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    const it = items[+b.dataset.i];
    if (game) game.destroy();
    $('#eg').innerHTML = `<div class="banner info" style="margin-bottom:12px">🎯 ${esc(it.goal)}</div><div id="egb"></div>`;
    game = mountGame($('#egb'), { fen: it.fen, color: it.fen.split(' ')[1], level: 7, goal: it.task });
    $('#eg').scrollIntoView({ behavior: 'smooth' });
  };
  return () => game && game.destroy();
}

function coords(app) {
  app.innerHTML = `<a href="#/train" class="small">← Training</a><h1 style="margin-top:8px">Board vision</h1>
  <div class="play-layout"><div id="bd"></div>
    <div class="side"><div class="card"><div class="coord-target" id="tg">?</div>
      <div class="row" style="justify-content:space-between"><span class="bigscore" id="sc">0</span><span class="pill b" id="tm">30s</span></div>
      <div class="row" style="margin-top:10px"><div class="seg" id="or"><button data-v="white" class="on">White side</button><button data-v="black">Black side</button></div>
      <button class="btn pink" id="go">Start (30 seconds)</button></div>
      <p class="small muted" style="margin-top:10px">Click the square that is named. Best: <b id="best">${store.get('coordsBest', 0)}</b></p></div></div></div>`;
  const g = { get: () => null, moves: () => [], inCheck: () => false, turn: () => 'w', board: () => [] }; // empty board
  let target = null, score = 0, timer = null, end = 0;
  const board = new Board($('#bd'), { movable: null, onSquare: sq => {
    if (!target) return;
    if (sq === target) { score++; $('#sc').textContent = score; board.mark({ [sq]: 'ok' }); next(); }
    else { board.mark({ [sq]: 'no' }); }
  } });
  board.set(g);
  const next = () => { target = 'abcdefgh'[Math.floor(Math.random() * 8)] + (1 + Math.floor(Math.random() * 8)); $('#tg').textContent = target; };
  $('#or').onclick = e => { const b = e.target.closest('button'); if (!b) return; board.setOrientation(b.dataset.v); $('#or').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); };
  $('#go').onclick = () => {
    score = 0; $('#sc').textContent = 0; end = Date.now() + 30000; next();
    clearInterval(timer);
    timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      $('#tm').textContent = left + 's';
      if (!left) {
        clearInterval(timer); target = null; $('#tg').textContent = score + ' ✓';
        if (score > store.get('coordsBest', 0)) { store.set('coordsBest', score); $('#best').textContent = score; confetti(); }
        addXp(score, 'Board vision');
      }
    }, 200);
  };
  return () => clearInterval(timer);
}
