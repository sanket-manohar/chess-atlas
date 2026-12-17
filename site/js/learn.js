import { $, Chess, esc, load, store, md, addXp, confetti, movesHtml, sanLine } from './core.js';
import { Board } from './board.js';
import { mountGame } from './play.js';

const SECTIONS = [
  ['rules', 'Rules', 'How the pieces move, special moves, notation.', 't3'],
  ['tactics', 'Tactics', 'Forks, pins, skewers, mating patterns.', 't2'],
  ['strategy', 'Strategy', 'Plans, pawn structure, good and bad pieces.', 't5'],
  ['endgames', 'Endgames', 'Win won positions and save lost ones.', 't4'],
];

// Practise a fixed line: the learner plays their moves, replies come automatically.
export function lineTrainer(root, { fen, line, goal, onSolved, orientation }) {
  const chess = new Chess(fen);
  const userColor = chess.turn();
  let i = 0, mistakes = 0;
  root.innerHTML = `<div class="banner info" data-s>🎯 ${esc(goal || 'Find the right moves')}</div><div data-b style="margin-top:10px"></div>`;
  const s = root.querySelector('[data-s]');
  const board = new Board(root.querySelector('[data-b]'), { orientation: orientation || (userColor === 'w' ? 'white' : 'black'), movable: userColor === 'w' ? 'white' : 'black', onMove });
  board.set(chess);
  function onMove(from, to, promo) {
    const exp = line[i];
    const tmp = new Chess(chess.fen());
    const m = tmp.move({ from, to, promotion: promo || 'q' });
    if (!m) return;
    const u = m.from + m.to + (m.promotion || '');
    if (u !== exp && !(exp.length === 4 && u === exp) && !(tmp.isCheckmate() && line.length - 1 === i)) {
      mistakes++;
      board.mark({ [to]: 'no' }); s.className = 'banner bad'; s.textContent = '❌ Not this one. Try again!';
      if (mistakes >= 2) { board.mark({ [exp.slice(0, 2)]: 'hint' }); s.textContent = '💡 Hint: move the highlighted piece.'; }
      return;
    }
    const played = chess.move({ from, to, promotion: promo || 'q' }); i++;
    board.set(chess, played); board.mark({ [played.to]: 'ok' });
    if (i >= line.length) { s.className = 'banner good'; s.textContent = '🎉 Excellent! Exercise complete.'; board.setMovable(null); onSolved && onSolved(mistakes); return; }
    board.setMovable(null);
    setTimeout(() => {
      const r = chess.move({ from: line[i].slice(0, 2), to: line[i].slice(2, 4), promotion: line[i][4] }); i++;
      board.set(chess, r); board.mark({});
      if (i >= line.length) { s.className = 'banner good'; s.textContent = '🎉 Excellent!'; onSolved && onSolved(mistakes); return; }
      board.setMovable(userColor === 'w' ? 'white' : 'black');
      s.className = 'banner info'; s.textContent = '✅ Good. Your move again.';
    }, 450);
  }
  return board;
}

export async function learnView(app, section, slug) {
  const lessons = await load('lessons.json');
  const done = store.get('lessonsDone', {});
  if (!section) {
    app.innerHTML = `<h1>Learn chess</h1><p class="muted">From your very first move to master-level endgames. Lessons are marked by level; finish a lesson to earn XP.</p>
    ${SECTIONS.map(([key, name, desc, t]) => {
      const ls = lessons.filter(l => l.section === key).sort((a, b) => a.order - b.order);
      return `<section style="margin:22px 0"><div class="tile ${t}" style="min-height:0;margin-bottom:12px"><h3>${name}</h3><p>${desc}</p></div>
      <div class="grid g3">${ls.map(l => `<a class="ltile" href="#/learn/${key}/${l.slug}"><div class="row" style="justify-content:space-between"><span class="level lv-${l.level.split(' ')[0]}">${esc(l.level)}</span>${done[key + '/' + l.slug] ? '<span class="done-tick">✔ done</span>' : ''}</div>
        <h3 style="margin:8px 0 4px">${esc(l.title)}</h3><div class="small muted">${l.practice?.length ? l.practice.length + ' practice position(s)' : 'Read and explore'}${l.theme ? ' · puzzles' : ''}</div></a>`).join('')}</div></section>`;
    }).join('')}
    <section class="tile t6" style="min-height:0"><h3>Openings</h3><p>${'Every named opening, with plans, traps and master games.'} <a href="#/openings" style="color:#fff;text-decoration:underline">Open the opening library →</a></p></section>`;
    return;
  }
  const l = lessons.find(x => x.section === section && x.slug === slug);
  if (!l) throw new Error('Lesson not found');
  const body = l.markdown.replace(/^# .*\n/, '').replace(/## Practice positions[\s\S]*$/, '').replace(/More practice:.*$/m, '').replace(/^\*\*Level:\*\*.*$/m, '');
  const sameSection = lessons.filter(x => x.section === section).sort((a, b) => a.order - b.order);
  const idx = sameSection.indexOf(l), nxt = sameSection[idx + 1];
  app.innerHTML = `<a href="#/learn" class="small">← Learn</a>
  <div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,560px);margin-top:10px" id="lg">
    <article class="card lesson"><span class="level lv-${l.level.split(' ')[0]}">${esc(l.level)}</span><h1 style="margin-top:10px">${esc(l.title)}</h1>${md(body)}
      ${l.theme ? `<a class="btn pink" href="#/puzzles/themes?theme=${esc(l.theme)}">🧩 Practise with puzzles</a>` : ''}
      <div class="row" style="margin-top:16px"><button class="btn mint" id="done">${done[section + '/' + slug] ? '✔ Completed' : 'Mark as completed'}</button>
      ${nxt ? `<a class="btn ghost" href="#/learn/${section}/${nxt.slug}">Next: ${esc(nxt.title)} →</a>` : ''}</div></article>
    <div id="prac"></div>
  </div>`;
  if (matchMedia('(max-width: 920px)').matches) $('#lg').style.gridTemplateColumns = '1fr';
  const complete = () => {
    const d = store.get('lessonsDone', {});
    if (!d[section + '/' + slug]) { d[section + '/' + slug] = 1; store.set('lessonsDone', d); addXp(20, 'Lesson complete'); confetti(40); }
    $('#done').textContent = '✔ Completed';
  };
  $('#done').onclick = complete;
  const prac = $('#prac');
  const items = l.practice || [];
  if (!items.length) { prac.innerHTML = '<div class="card"><h3>Try it on the board</h3><div id="free"></div></div>'; const b = new Board($('#free'), { movable: 'both', onMove: (f, t, p) => { g.move({ from: f, to: t, promotion: p || 'q' }); b.set(g, g.history({ verbose: true }).pop()); } }); const g = new Chess(); b.set(g); return; }
  let current = 0, solved = 0, game = null;
  const show = () => {
    if (game) { game.destroy(); game = null; }
    const it = items[current];
    prac.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Practice ${current + 1} / ${items.length}</h3>
      <div class="row">${items.length > 1 ? '<button class="btn ghost sm" id="pp">◀</button><button class="btn ghost sm" id="pn">▶</button>' : ''}</div></div><div id="pa" style="margin-top:10px"></div></div>`;
    if (items.length > 1) { $('#pp').onclick = () => { current = (current + items.length - 1) % items.length; show(); }; $('#pn').onclick = () => { current = (current + 1) % items.length; show(); }; }
    const area = $('#pa');
    if (it.task === 'line') {
      lineTrainer(area, { fen: it.fen, line: it.line, goal: it.goal, onSolved: () => { solved++; addXp(5, 'Exercise'); if (solved >= items.filter(x => x.task === 'line').length) complete(); } });
    } else if (it.task === 'win' || it.task === 'draw') {
      area.innerHTML = `<div class="banner info">🎯 ${esc(it.goal)}</div><p class="small muted" style="margin-top:8px">You play against the computer at full strength. Use hints if you get stuck.</p><div id="eg"></div>`;
      const color = it.fen.split(' ')[1];
      game = mountGame($('#eg'), { fen: it.fen, color, level: 7, goal: it.task, onEnd: (r, ok) => { if (ok) complete(); } });
      $('#eg .play-layout').style.gridTemplateColumns = '1fr';
    } else {
      const g = new Chess(it.fen);
      area.innerHTML = `<div class="banner info">${esc(it.goal)}</div><div id="fb" style="margin-top:10px"></div>`;
      const b = new Board($('#fb'), { movable: 'both', onMove: (f, t, p) => { const m = g.move({ from: f, to: t, promotion: p || 'q' }); if (m) { if (g.turn() !== it.fen.split(' ')[1]) { const fen = g.fen().split(' '); fen[1] = it.fen.split(' ')[1]; fen[3] = '-'; try { g.load(fen.join(' ')); } catch { /* keep */ } } b.set(g, m); } } });
      b.set(g);
    }
  };
  show();
  return () => game && game.destroy();
}

export async function openingsView(app, slug) {
  const data = await load('openings.json');
  if (!slug) {
    const fams = data.families;
    const curated = fams.filter(f => f.curated).sort((a, b) => b.variations - a.variations);
    app.innerHTML = `<h1>Opening library</h1><p class="muted">${fams.length} opening families and ${data.lines.length.toLocaleString()} named variations. Start with the essentials, then explore everything.</p>
      <h2 style="margin-top:18px">Essential openings</h2><div class="grid g3">${curated.map(card).join('')}</div>
      <div class="row" style="margin:26px 0 12px;justify-content:space-between"><h2 style="margin:0">All openings</h2><input type="search" id="oq" placeholder="Search openings or ECO (e.g. B90)…" style="min-width:240px"></div>
      <div class="grid g4" id="all"></div>`;
    const draw = () => {
      const q = $('#oq').value.toLowerCase();
      $('#all').innerHTML = fams.filter(f => !q || f.family.toLowerCase().includes(q) || f.eco.some(e => e.toLowerCase().startsWith(q))).map(card).join('');
    };
    $('#oq').oninput = draw; draw();
    return;
  }
  const fam = data.families.find(f => f.slug === slug);
  if (!fam) throw new Error('Opening not found');
  const lines = data.lines.filter(l => l[3] === slug).map(l => ({ eco: l[0], name: l[1], uci: l[2].split(' ') }));
  lines.sort((a, b) => a.uci.length - b.uci.length);
  const note = fam.note;
  const og = await load('opening-games.json').catch(() => ({}));
  const games = og[slug] || [];
  app.innerHTML = `<a href="#/openings" class="small">← Opening library</a>
  <h1 style="margin-top:8px">${esc(fam.family)}</h1>
  <div class="row">${fam.eco.map(e => `<span class="pill b">${e}</span>`).join('')}<span class="pill">${lines.length} variations</span>${note?.level ? `<span class="pill o">${esc(note.level)}</span>` : ''}</div>
  <div class="play-layout" style="margin-top:16px">
    <div><div id="bd"></div><div class="ctrl" style="margin-top:10px"><button class="btn ghost sm" id="f">⏮</button><button class="btn ghost sm" id="p">◀</button><button class="btn ghost sm" id="n">▶</button><button class="btn ghost sm" id="l">⏭</button><button class="btn ghost sm" id="flip">⇅</button></div>
      <div class="card" style="margin-top:12px"><div class="moves" id="mv"></div></div></div>
    <div class="side">
      ${note ? `<div class="card lesson"><h3>The idea</h3><p>${esc(note.idea)}</p>${note.plans ? '<h3>Plans</h3><ul>' + note.plans.map(p => `<li>${esc(p)}</li>`).join('') + '</ul>' : ''}${note.traps ? '<h3>Watch out</h3><ul>' + note.traps.map(p => `<li>${esc(p)}</li>`).join('') + '</ul>' : ''}</div>` : ''}
      <div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Variations</h3><a class="btn sun sm" id="train">🎯 Train this line</a></div>
        <input type="search" id="vq" placeholder="Filter variations…" style="width:100%;margin:10px 0">
        <div id="vl" style="max-height:340px;overflow:auto"></div></div>
      ${games.length ? `<div class="card"><h3>Master games</h3>${games.slice(0, 15).map(g => `<a class="row small" style="justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line);color:var(--ink)" href="#/game/${g[0]}/${g[1]}"><span>${esc(g[2])} – ${esc(g[3])}</span><b>${esc(g[4])}</b></a>`).join('')}</div>` : ''}
    </div>
  </div>`;
  let sel = 0, ply = 0;
  const chess = new Chess();
  const board = new Board($('#bd'), { movable: null });
  const go = n => {
    const ln = lines[sel];
    ply = Math.max(0, Math.min(ln.uci.length, n));
    chess.reset(); let last = null;
    for (let i = 0; i < ply; i++) last = chess.move({ from: ln.uci[i].slice(0, 2), to: ln.uci[i].slice(2, 4), promotion: ln.uci[i][4] });
    board.set(chess, last);
    $('#mv').innerHTML = movesHtml(sanLine(undefined, ln.uci), ply);
    $('#train').href = `#/train/openings?family=${slug}&line=${encodeURIComponent(ln.uci.join(' '))}&name=${encodeURIComponent(ln.name)}`;
  };
  const drawList = () => {
    const q = $('#vq').value.toLowerCase();
    $('#vl').innerHTML = lines.map((l, i) => (!q || l.name.toLowerCase().includes(q)) ? `<div class="row small" data-i="${i}" style="cursor:pointer;padding:6px 8px;border-radius:10px;${i === sel ? 'background:var(--line)' : ''}"><span class="pill">${l.eco}</span><span>${esc(l.name.split(':')[1]?.trim() || 'Main line')}</span></div>` : '').join('');
  };
  $('#vl').onclick = e => { const r = e.target.closest('[data-i]'); if (!r) return; sel = +r.dataset.i; drawList(); go(lines[sel].uci.length); };
  $('#vq').oninput = drawList;
  $('#f').onclick = () => go(0); $('#p').onclick = () => go(ply - 1); $('#n').onclick = () => go(ply + 1); $('#l').onclick = () => go(lines[sel].uci.length);
  $('#flip').onclick = () => board.flip();
  $('#mv').onclick = e => { const m = e.target.closest('[data-i]'); if (m) go(+m.dataset.i); };
  drawList(); go(lines[0].uci.length);
}

function card(f) {
  return `<a class="ltile" href="#/openings/${f.slug}"><div class="row" style="justify-content:space-between"><b>${esc(f.family)}</b>${f.curated ? '<span class="pill o">★</span>' : ''}</div>
    <div class="small muted">${esc(f.eco.slice(0, 3).join(', '))}${f.eco.length > 3 ? '…' : ''} · ${f.variations} lines</div>
    <div class="small" style="margin-top:4px">${esc(f.first_moves.map((m, i) => i % 2 ? m : `${i / 2 + 1}.${m}`).join(' '))}</div></a>`;
}
