import { $, Chess, esc, load, store, avatar, flag, titlePill, md, movesHtml, sanLine, engineMove, scoreText, evalPct, addXp, toast } from './core.js';
import { Board } from './board.js';

const app = $('#app');
let cleanup = null;

// ---------- theme
const themeBtn = $('#theme');
const applyTheme = t => { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; };
applyTheme(store.get('theme', null));
themeBtn.onclick = () => {
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  const t = dark ? 'light' : 'dark'; store.set('theme', t); applyTheme(t);
};
$('#xp').textContent = '⭐ ' + store.get('xp', 0) + ' XP';

// ---------- router
const routes = [
  [/^\/?$/, home],
  [/^\/players$/, players],
  [/^\/player\/([^/]+)$/, player],
  [/^\/game\/([^/]+)\/([^/]+)$/, gameView],
  [/^\/explorer$/, explorer],
  [/^\/about$/, about],
  [/^\/play(?:\/(.*))?$/, (...a) => import('./play.js').then(m => m.view(app, ...a))],
  [/^\/puzzles(?:\/(.*))?$/, (...a) => import('./puzzles.js').then(m => m.view(app, ...a))],
  [/^\/train(?:\/([^/]+))?(?:\/(.*))?$/, (...a) => import('./train.js').then(m => m.view(app, ...a))],
  [/^\/learn(?:\/([^/]+)\/([^/]+))?$/, (...a) => import('./learn.js').then(m => m.learnView(app, ...a))],
  [/^\/openings(?:\/([^/]+))?$/, (...a) => import('./learn.js').then(m => m.openingsView(app, ...a))],
];

async function route() {
  if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; }
  const path = decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
  const [p, query] = path.split('?');
  const params = new URLSearchParams(query || '');
  document.querySelectorAll('nav.main a').forEach(a => a.classList.toggle('on', p.startsWith('/' + a.dataset.nav)));
  window.scrollTo(0, 0);
  app.innerHTML = '<div class="spin"></div>';
  for (const [re, fn] of routes) {
    const m = p.match(re);
    if (m) {
      try {
        const res = await fn(...m.slice(1), params);
        if (typeof res === 'function') cleanup = res;
      } catch (err) {
        console.error(err);
        app.innerHTML = `<div class="card empty"><h2>Something went wrong</h2><p>${esc(err.message)}</p><a class="btn" href="#/">Go home</a></div>`;
      }
      return;
    }
  }
  app.innerHTML = '<div class="card empty"><h2>Page not found</h2><a class="btn" href="#/">Go home</a></div>';
}
window.addEventListener('hashchange', route);
export function setCleanup(fn) { cleanup = fn; }
route();

// ---------- home
async function home() {
  const stats = await load('stats.json').catch(() => ({}));
  const xp = store.get('xp', 0), solved = store.get('puzzlesSolved', 0), rating = store.get('puzzleRating', 800);
  app.innerHTML = `
  <section class="hero">
    <div>
      <span class="pill b">Open source · free forever</span>
      <h1 style="margin-top:12px">The whole world of chess, <span class="grad">in one atlas.</span></h1>
      <p class="lead">Replay the games of the world's top players, play a computer that learned from them, solve puzzles that get harder as you grow, and learn every opening, tactic and endgame step by step.</p>
      <div class="row">
        <a class="btn" href="#/play">♟ Play now</a>
        <a class="btn pink" href="#/puzzles">🧩 Solve puzzles</a>
        <a class="btn ghost" href="#/learn">📚 Start learning</a>
      </div>
      <div class="stats">
        <div class="stat"><b>${(stats.players || 0).toLocaleString()}</b><span>top players</span></div>
        <div class="stat"><b>${(stats.games || 0).toLocaleString()}</b><span>master games</span></div>
        <div class="stat"><b>${(stats.openings || 0).toLocaleString()}</b><span>opening lines</span></div>
        <div class="stat"><b>${(stats.puzzles || 0).toLocaleString()}</b><span>puzzles</span></div>
      </div>
    </div>
    <div id="hero-board"></div>
  </section>
  <section class="grid g3">
    <a class="tile t1" href="#/play"><span class="ico">♚</span><h3>Play the computer</h3><p>8 levels from Pawn to Atlas. Hints, take-backs and a coach.</p></a>
    <a class="tile t2" href="#/puzzles"><span class="ico">🧩</span><h3>Puzzles</h3><p>Rated puzzles, themes, Puzzle Rush and Streak. Your rating: ${rating}.</p></a>
    <a class="tile t3" href="#/train"><span class="ico">🎯</span><h3>Training</h3><p>Opening drills, guess the grandmaster's move, endgames, board vision.</p></a>
    <a class="tile t4" href="#/learn"><span class="ico">📚</span><h3>Learn</h3><p>Rules, tactics, strategy and endgames, beginner to master.</p></a>
    <a class="tile t5" href="#/players"><span class="ico">🏆</span><h3>Players</h3><p>The world's top players, their ratings and their games.</p></a>
    <a class="tile t6" href="#/explorer"><span class="ico">🧭</span><h3>Opening explorer</h3><p>What do the best players play here? See it move by move.</p></a>
  </section>
  <section class="card" style="margin-top:22px">
    <div class="row" style="justify-content:space-between"><h3 style="margin:0">Your progress</h3><span class="muted small">saved in this browser</span></div>
    <div class="stats"><div class="stat"><b>${xp}</b><span>XP</span></div><div class="stat"><b>${rating}</b><span>puzzle rating</span></div>
    <div class="stat"><b>${solved}</b><span>puzzles solved</span></div><div class="stat"><b>${Object.keys(store.get('lessonsDone', {})).length}</b><span>lessons done</span></div></div>
  </section>`;
  // animated hero board: a famous miniature
  const el = $('#hero-board');
  const b = new Board(el, { movable: null });
  const line = 'e2e4 e7e5 g1f3 d7d6 d2d4 c8g4 d4e5 g4f3 d1f3 d6e5 f1c4 g8f6 f3b3 d8e7 b1c3 c7c6 c1g5 b7b5 c3b5 c6b5 c4b5 b8d7 e1c1 a8d8 d1d7 d8d7 h1d1 e7e6 b5d7 f6d7 b3b8 d7b8 d1d8'.split(' ');
  const g = new Chess();
  let i = 0;
  const timer = setInterval(() => {
    if (i >= line.length) { g.reset(); i = 0; b.set(g); return; }
    const u = line[i++];
    const m = g.move({ from: u.slice(0, 2), to: u.slice(2, 4) });
    b.set(g, m);
  }, 1100);
  b.set(g);
  return () => clearInterval(timer);
}

// ---------- players
async function players(params) {
  const list = await load('players.json');
  const feds = [...new Set(list.map(p => p.fed).filter(Boolean))].sort();
  app.innerHTML = `
    <h1>Top players</h1>
    <p class="muted">The ${list.length.toLocaleString()} highest rated active players by FIDE rating, with every game we could collect from public tournament broadcasts.</p>
    <div class="row" style="margin:14px 0 18px">
      <input type="search" id="q" placeholder="Search a player…" style="flex:1;min-width:200px" value="${esc(params?.get?.('q') || '')}">
      <select id="fed"><option value="">All federations</option>${feds.map(f => `<option>${esc(f)}</option>`).join('')}</select>
      <select id="title"><option value="">All titles</option><option>GM</option><option>IM</option><option>FM</option><option>WGM</option></select>
      <select id="sort"><option value="rank">Sort: rating</option><option value="games">Sort: most games</option><option value="young">Sort: youngest</option><option value="name">Sort: name</option></select>
    </div>
    <div class="grid g3" id="plist"></div>
    <div class="row" style="justify-content:center;margin-top:18px"><button class="btn ghost" id="more">Show more</button></div>`;
  let shown = 60;
  const draw = () => {
    const q = $('#q').value.toLowerCase().trim(), fed = $('#fed').value, title = $('#title').value, sort = $('#sort').value;
    let rows = list.filter(p => (!q || p.name.toLowerCase().includes(q)) && (!fed || p.fed === fed) && (!title || p.title === title));
    if (sort === 'games') rows.sort((a, b) => b.games - a.games);
    else if (sort === 'young') rows.sort((a, b) => (b.born || 0) - (a.born || 0));
    else if (sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name));
    else rows.sort((a, b) => (a.rank || 1e9) - (b.rank || 1e9));
    $('#plist').innerHTML = rows.slice(0, shown).map(p => `
      <a class="pcard" href="#/player/${p.slug}">${avatar(p)}
        <div style="min-width:0"><div class="rank">#${p.rank ?? '–'}</div><div class="nm">${esc(p.name)}</div>
        <div class="row small" style="gap:6px;margin-top:4px">${titlePill(p.title)}${flag(p.fed)}<span class="pill o">${p.rating ?? ''}</span>${p.games ? `<span class="muted">${p.games} games</span>` : ''}</div></div></a>`).join('')
      || '<div class="empty">No player matches.</div>';
    $('#more').style.display = rows.length > shown ? '' : 'none';
  };
  ['q', 'fed', 'title', 'sort'].forEach(id => $('#' + id).addEventListener('input', () => { shown = 60; draw(); }));
  $('#more').onclick = () => { shown += 60; draw(); };
  draw();
}

async function player(slug) {
  const { profile: p, games } = await load(`players/${slug}.json`);
  const name = p.name;
  const isMe = g => (g.white_fide && g.white_fide === p.fide_id) ? 'w' : (g.black_fide && g.black_fide === p.fide_id) ? 'b' :
    (g.white.toLowerCase().includes(name.split(' ').pop().toLowerCase()) ? 'w' : 'b');
  let w = 0, d = 0, l = 0;
  const openings = {};
  for (const g of games) {
    const side = isMe(g); g._side = side;
    if (g.result === '1/2-1/2') d++;
    else if ((g.result === '1-0' && side === 'w') || (g.result === '0-1' && side === 'b')) w++;
    else if (g.result !== '*') l++;
    if (g.opening) { const k = g.opening.split(':')[0]; openings[k] = (openings[k] || 0) + 1; }
  }
  const tot = Math.max(1, w + d + l);
  const topOpen = Object.entries(openings).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const ph = p.photo;
  app.innerHTML = `
  <a href="#/players" class="small">← All players</a>
  <section class="card" style="margin:12px 0 18px">
    <div class="row" style="gap:22px;align-items:flex-start">
      <div>${avatar({ name, photo: ph?.url }, true)}
        ${ph ? `<div class="credit">Photo: ${esc(ph.artist || 'unknown')} · <a href="${esc(ph.file_page)}" target="_blank" rel="noopener">${esc(ph.license)}</a>, via Wikimedia Commons</div>` : ''}</div>
      <div style="flex:1;min-width:240px">
        <div class="rank">#${p.rank ?? '–'} in Chess Atlas by FIDE rating</div>
        <h1 style="margin:2px 0 8px">${esc(name)}</h1>
        <div class="row">${titlePill(p.title)}${p.women_title ? titlePill(p.women_title) : ''}${flag(p.federation || p.country)}
          <span class="pill o">FIDE ${p.standard_rating ?? '–'}</span>${p.birth_year ? `<span class="pill">Born ${p.birth_year}</span>` : ''}</div>
        <div class="stats" style="grid-template-columns:repeat(4,1fr)">
          <div class="stat"><b>${games.length}</b><span>games here</span></div>
          <div class="stat"><b style="color:var(--good)">${w}</b><span>wins</span></div>
          <div class="stat"><b>${d}</b><span>draws</span></div>
          <div class="stat"><b style="color:var(--bad)">${l}</b><span>losses</span></div>
        </div>
        <div class="bar3"><i style="width:${w / tot * 100}%"></i><i style="width:${d / tot * 100}%"></i><i style="width:${l / tot * 100}%"></i></div>
        <p class="small muted" style="margin-top:12px">
          <a href="${esc(p.fide_profile_url)}" target="_blank" rel="noopener">Official FIDE profile</a>
          ${p.wikipedia_url ? ` · <a href="${esc(p.wikipedia_url)}" target="_blank" rel="noopener">Wikipedia</a>` : ''}
          · Rating: ${esc(p.rating_source || 'FIDE')} · checked ${esc(p.rating_list_checked || '')}</p>
      </div>
    </div>
  </section>
  <div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(240px,320px)">
    <section class="card">
      <div class="row" style="justify-content:space-between"><h2 style="margin:0">Games</h2>
        <input type="search" id="gq" placeholder="Filter: opponent, event, opening…" style="min-width:200px;flex:1;max-width:340px"></div>
      <div class="table-scroll" style="margin-top:10px"><table class="list" id="gt"></table></div>
      <div class="row" style="justify-content:center;margin-top:12px"><button class="btn ghost sm" id="gmore">Show more</button></div>
    </section>
    <aside class="card"><h3>Favourite openings</h3>
      ${topOpen.length ? topOpen.map(([o, n]) => `<div class="row" style="justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line)"><span>${esc(o)}</span><b>${n}</b></div>`).join('') : '<p class="muted">No games yet.</p>'}
      ${games.length ? `<a class="btn sun" style="margin-top:14px;width:100%" href="#/train/guess?player=${slug}">🎯 Guess ${esc(name.split(' ').pop())}'s moves</a>` : ''}
    </aside>
  </div>`;
  let shown = 50;
  const draw = () => {
    const q = $('#gq').value.toLowerCase();
    const rows = games.filter(g => !q || [g.white, g.black, g.event, g.opening].join(' ').toLowerCase().includes(q));
    $('#gt').innerHTML = '<tr><th>Date</th><th>White</th><th>Black</th><th>Result</th><th>Opening</th><th>Event</th></tr>' +
      rows.slice(0, shown).map(g => `<tr class="click" data-id="${g.id}"><td>${esc(g.date)}</td><td>${esc(g.white)} <span class="muted small">${g.white_elo || ''}</span></td>
        <td>${esc(g.black)} <span class="muted small">${g.black_elo || ''}</span></td><td><b>${esc(g.result)}</b></td><td class="small">${esc(g.opening || '')}</td><td class="small muted">${esc(g.event)}</td></tr>`).join('');
    $('#gmore').style.display = rows.length > shown ? '' : 'none';
    if (!rows.length) $('#gt').innerHTML = '<tr><td class="empty">No games yet. New games are added every week.</td></tr>';
  };
  $('#gt').addEventListener('click', e => { const tr = e.target.closest('tr[data-id]'); if (tr) location.hash = `#/game/${slug}/${tr.dataset.id}`; });
  $('#gq').oninput = () => { shown = 50; draw(); };
  $('#gmore').onclick = () => { shown += 50; draw(); };
  draw();
}

// ---------- game replay
async function gameView(slug, id) {
  const { profile, games } = await load(`players/${slug}.json`);
  const g = games.find(x => x.id === id);
  if (!g) throw new Error('Game not found');
  const uci = g.moves ? g.moves.split(' ') : [];
  const sans = sanLine(undefined, uci);
  app.innerHTML = `
  <a href="#/player/${slug}" class="small">← ${esc(profile.name)}</a>
  <h2 style="margin:8px 0 4px">${esc(g.white)} – ${esc(g.black)} <span class="pill b">${esc(g.result)}</span></h2>
  <p class="muted small">${esc(g.event)} · Round ${esc(g.round)} · ${esc(g.date)}${g.opening ? ' · ' + esc(g.eco || '') + ' ' + esc(g.opening) : ''}${g.site && g.site.startsWith('http') ? ` · <a href="${esc(g.site)}" target="_blank" rel="noopener">source</a>` : ''}</p>
  <div class="play-layout">
    <div><div class="player-strip" id="top"></div><div id="bd"></div><div class="player-strip" id="bot"></div></div>
    <div class="side">
      <div class="card">
        <div class="ctrl">
          <button class="btn ghost sm" id="first" title="Start">⏮</button><button class="btn ghost sm" id="prev" title="Back">◀</button>
          <button class="btn sm" id="auto">▶ Play</button><button class="btn ghost sm" id="next" title="Forward">▶</button>
          <button class="btn ghost sm" id="last" title="End">⏭</button><button class="btn ghost sm" id="flip" title="Flip">⇅</button>
        </div>
        <div class="row" style="margin-top:10px"><span class="small muted">Speed</span><div class="seg" id="speed"><button data-v="2000">Slow</button><button data-v="1100" class="on">Normal</button><button data-v="450">Fast</button></div></div>
        <div class="evalbar" id="eb" style="display:none"><i style="width:50%"></i></div>
        <div class="row small" id="einfo"></div>
        <div class="row" style="margin-top:8px"><button class="btn mint sm" id="analyse">🔍 Computer analysis</button>
          <a class="btn sun sm" href="#/train/guess?player=${slug}&game=${id}">🎯 Guess the moves</a></div>
      </div>
      <div class="card"><div class="moves" id="mv"></div></div>
    </div>
  </div>`;
  const chess = new Chess();
  const board = new Board($('#bd'), { movable: null });
  let ply = 0, timer = null, analysing = false, speed = 1100, token = 0;
  const strips = () => {
    const white = `<span>⚪ ${esc(g.white)} ${g.white_elo ? `<span class="muted">${g.white_elo}</span>` : ''}</span>`;
    const black = `<span>⚫ ${esc(g.black)} ${g.black_elo ? `<span class="muted">${g.black_elo}</span>` : ''}</span>`;
    const flip = board.orientation === 'black';
    $('#top').innerHTML = flip ? white : black; $('#bot').innerHTML = flip ? black : white;
  };
  const go = n => {
    ply = Math.max(0, Math.min(uci.length, n));
    chess.reset(); let last = null;
    for (let i = 0; i < ply; i++) last = chess.move({ from: uci[i].slice(0, 2), to: uci[i].slice(2, 4), promotion: uci[i][4] });
    board.set(chess, last); board.arrows([]);
    $('#mv').innerHTML = movesHtml(sans, ply);
    const cur = $('#mv .cur'); if (cur) cur.scrollIntoView({ block: 'nearest' });
    if (analysing) analyse();
  };
  const analyse = async () => {
    const my = ++token;
    $('#eb').style.display = ''; $('#einfo').textContent = 'Thinking…';
    const turn = chess.turn();
    const res = await engineMove({ fen: chess.fen(), level: 6, movetime: 1200, useBook: false,
      onInfo: i => { if (my !== token) return; $('#eb i').style.width = evalPct(i.score, turn) + '%'; } });
    if (my !== token || !res.move) { if (!res.move && my === token) $('#einfo').textContent = chess.isCheckmate() ? 'Checkmate' : 'Game over'; return; }
    $('#eb i').style.width = evalPct(res.score, turn) + '%';
    $('#einfo').innerHTML = `<b>${scoreText(res.score, turn)}</b> <span class="muted">best: ${esc(sanLine(chess.fen(), res.pv.slice(0, 5)).join(' '))} (depth ${res.depth})</span>`;
    board.arrows([[res.move.slice(0, 2), res.move.slice(2, 4), '#2f9bff']]);
  };
  const stop = () => { clearInterval(timer); timer = null; $('#auto').textContent = '▶ Play'; };
  $('#first').onclick = () => { stop(); go(0); };
  $('#prev').onclick = () => { stop(); go(ply - 1); };
  $('#next').onclick = () => { stop(); go(ply + 1); };
  $('#last').onclick = () => { stop(); go(uci.length); };
  $('#flip').onclick = () => { board.flip(); strips(); };
  $('#auto').onclick = () => {
    if (timer) return stop();
    if (ply >= uci.length) go(0);
    $('#auto').textContent = '⏸ Pause';
    timer = setInterval(() => { if (ply >= uci.length) stop(); else go(ply + 1); }, speed);
  };
  $('#speed').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    speed = +b.dataset.v; $('#speed').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    if (timer) { stop(); $('#auto').click(); }
  };
  $('#analyse').onclick = () => { analysing = !analysing; $('#analyse').textContent = analysing ? '✖ Stop analysis' : '🔍 Computer analysis'; if (analysing) analyse(); else { token++; $('#eb').style.display = 'none'; $('#einfo').textContent = ''; board.arrows([]); } };
  $('#mv').onclick = e => { const m = e.target.closest('[data-i]'); if (m) { stop(); go(+m.dataset.i); } };
  const keys = e => { if (e.key === 'ArrowLeft') { stop(); go(ply - 1); } if (e.key === 'ArrowRight') { stop(); go(ply + 1); } };
  window.addEventListener('keydown', keys);
  strips(); go(0);
  return () => { stop(); token++; window.removeEventListener('keydown', keys); };
}

// ---------- opening explorer
async function explorer() {
  const [book, openings] = await Promise.all([load('book.json'), load('openings.json')]);
  const byUci = new Map(openings.lines.map(l => [l[2], l]));
  app.innerHTML = `
  <h1>Opening explorer</h1>
  <p class="muted">Make moves on the board. The table shows what the top players chose in this exact position, how often, and how it scored.</p>
  <div class="play-layout">
    <div><div id="bd"></div></div>
    <div class="side">
      <div class="card"><div id="oname" class="display" style="font-size:20px">Starting position</div>
        <div class="ctrl" style="margin-top:10px"><button class="btn ghost sm" id="back">◀ Back</button><button class="btn ghost sm" id="reset">⟲ Reset</button><button class="btn ghost sm" id="flip">⇅ Flip</button></div></div>
      <div class="card"><div class="table-scroll"><table class="list" id="bt"></table></div></div>
      <div class="card"><div class="moves" id="mv"></div></div>
    </div>
  </div>`;
  const chess = new Chess();
  const hist = [];
  const board = new Board($('#bd'), { movable: 'both', onMove: (f, t, p) => play(f + t + (p || '')) });
  const play = u => { const m = chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || 'q' }); if (m) { hist.push(m); draw(); } };
  const draw = () => {
    board.set(chess, hist[hist.length - 1]);
    const key = chess.fen().split(' ').slice(0, 4).join(' ');
    const entries = book[key] || [];
    const total = entries.reduce((s, e) => s + e[1], 0);
    $('#bt').innerHTML = '<tr><th>Move</th><th>Games</th><th>White score</th><th></th></tr>' + (entries.length ? entries.map(([u, n, sc, th]) => {
      const tmp = new Chess(chess.fen()); const m = tmp.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      const ws = chess.turn() === 'w' ? sc : 1 - sc;
      return `<tr class="click" data-u="${u}"><td><b>${esc(m ? m.san : u)}</b></td><td>${n}${total ? ` <span class="muted small">${Math.round(n / total * 100)}%</span>` : ''}</td>
        <td>${n ? `<div class="bar3" style="width:120px"><i style="width:${ws * 100}%"></i><i style="width:0"></i><i style="width:${(1 - ws) * 100}%"></i></div>` : '<span class="muted small">theory</span>'}</td><td>${th ? '<span class="pill b">book</span>' : ''}</td></tr>`;
    }).join('') : '<tr><td class="muted">No master games reached this position yet.</td></tr>');
    const ucis = hist.map(m => m.from + m.to + (m.promotion || ''));
    let name = hist.length ? null : 'Starting position';
    for (let i = ucis.length; i > 0 && !name; i--) { const l = byUci.get(ucis.slice(0, i).join(' ')); if (l) name = `${l[0]} · ${l[1]}`; }
    $('#oname').textContent = name || 'Unnamed position';
    $('#mv').innerHTML = movesHtml(hist.map(m => m.san), hist.length);
  };
  $('#bt').onclick = e => { const tr = e.target.closest('tr[data-u]'); if (tr) play(tr.dataset.u); };
  $('#back').onclick = () => { if (hist.length) { chess.undo(); hist.pop(); draw(); } };
  $('#reset').onclick = () => { chess.reset(); hist.length = 0; draw(); };
  $('#flip').onclick = () => board.flip();
  draw();
}

// ---------- about
async function about() {
  app.innerHTML = `<div class="card lesson" style="max-width:860px;margin:0 auto">
  <h1>About Chess Atlas</h1>
  <p>Chess Atlas is an open-source chess encyclopedia and training site. Everything here is built only from public, freely licensed data, and the code is open for anyone to read and improve.</p>
  <h2>Where the data comes from</h2>
  <ul>
    <li><b>Games:</b> the <a href="https://database.lichess.org/#broadcasts" target="_blank" rel="noopener">Lichess broadcast database</a>, released under CC0 (public domain). Every game's exact source file and link is recorded in <code>database/provenance.csv</code>.</li>
    <li><b>Players and ratings:</b> the official <a href="https://ratings.fide.com" target="_blank" rel="noopener">FIDE rating list</a>: name, federation, titles, rating and birth year only.</li>
    <li><b>Photos:</b> <a href="https://commons.wikimedia.org" target="_blank" rel="noopener">Wikimedia Commons</a> images found through Wikidata, shown only when freely licensed, always with the author and licence. Images are linked, never copied.</li>
    <li><b>Puzzles:</b> the <a href="https://database.lichess.org/#puzzles" target="_blank" rel="noopener">Lichess puzzle database</a> (CC0).</li>
    <li><b>Opening names:</b> <a href="https://github.com/lichess-org/chess-openings" target="_blank" rel="noopener">lichess-org/chess-openings</a> (CC0).</li>
    <li><b>Lessons, engine and website:</b> written for this project.</li>
  </ul>
  <p>The full list is in <code>DATA_SOURCES.md</code> in the repository. If you are a rights holder and something here should not be, please open an issue and it will be removed.</p>
  <h2>The computer opponent</h2>
  <p>The engine is written from scratch for this project. In the opening it plays from a book learned from the top-player games in the database, then searches with alpha-beta. Eight levels go from a friendly beginner to full strength.</p>
  </div>`;
}

export { app };
