// Shared helpers: data loading, saved progress, engine client, markdown, UI bits.
import { Chess } from '../vendor/chess.js';
export { Chess };

const cache = new Map();
export function load(path) {
  if (!cache.has(path)) cache.set(path, fetch('data/' + path).then(r => { if (!r.ok) throw new Error(path + ' ' + r.status); return r.json(); }));
  return cache.get(path);
}

// ---------- saved progress (per browser; the site works without it)
const KEY = 'chess-atlas-progress-v1';
let memory = {};
try { memory = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { memory = {}; }
export const store = {
  get(k, d) { return k in memory ? memory[k] : d; },
  set(k, v) { memory[k] = v; try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* private mode */ } },
};
export function addXp(n, why) {
  const xp = store.get('xp', 0) + n;
  store.set('xp', xp);
  const el = document.getElementById('xp');
  if (el) el.textContent = '⭐ ' + xp + ' XP';
  if (why) toast(`+${n} XP · ${why}`);
}
export function levelFromXp(xp) { return Math.floor(Math.sqrt(xp / 40)) + 1; }

// ---------- UI
export const $ = (sel, root = document) => root.querySelector(sel);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function toast(msg) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200);
}
export function confetti(n = 70) {
  const colors = ['#6c3cff', '#ff5ea8', '#ffb400', '#12c8a0', '#2f9bff', '#ff6b4a'];
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    c.className = 'confetti';
    c.style.left = Math.random() * 100 + 'vw';
    c.style.background = colors[i % colors.length];
    c.style.animationDelay = Math.random() * 0.5 + 's';
    c.style.borderRadius = Math.random() > .5 ? '50%' : '2px';
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 2400);
  }
}
export const initials = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
export function avatar(p, big = false) {
  const cls = 'avatar' + (big ? ' big' : '');
  const url = p.photo?.url || p.photo;
  if (url && typeof url === 'string') return `<img class="${cls}" src="${esc(url)}" alt="${esc(p.name)}" loading="lazy" referrerpolicy="no-referrer" data-ini="${esc(initials(p.name))}" onerror="const s=document.createElement('span');s.className=this.className;s.textContent=this.dataset.ini;this.replaceWith(s)">`;
  return `<span class="${cls}">${esc(initials(p.name))}</span>`;
}
export const flag = fed => fed ? `<span class="pill">${esc(fed)}</span>` : '';
export const titlePill = t => t ? `<span class="pill b">${esc(t)}</span>` : '';

// ---------- moves
export function sanLine(fen, uciMoves) {
  const g = new Chess(fen);
  const out = [];
  for (const u of uciMoves) {
    const m = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    if (!m) break;
    out.push(m.san);
  }
  return out;
}
export const uciOf = m => m.from + m.to + (m.promotion || '');
export function movesHtml(sans, cur, startPly = 0) {
  let h = '';
  for (let i = 0; i < sans.length; i++) {
    const ply = startPly + i;
    if (ply % 2 === 0 || i === 0) {
      h += `<span class="n">${Math.floor(ply / 2) + 1}.</span>`;
      if (ply % 2 === 1) h += '<span class="m">…</span>';
    }
    h += `<span class="m ${i + 1 === cur ? 'cur' : ''}" data-i="${i + 1}">${esc(sans[i])}</span>`;
  }
  return h;
}

// ---------- engine client
let worker = null, nextId = 1;
const waiting = new Map();
let bookSent = false;
function getWorker() {
  if (!worker) {
    worker = new Worker('js/engine.js', { type: 'module' });
    worker.onmessage = e => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      if (e.data.type === 'info') w.onInfo && w.onInfo(e.data);
      else { waiting.delete(e.data.id); w.resolve(e.data); }
    };
  }
  if (!bookSent) {
    bookSent = true;
    load('book.json').then(data => worker.postMessage({ type: 'book', data })).catch(() => {});
  }
  return worker;
}
export function engineMove({ fen, moves = [], level = 5, movetime, depth, useBook = true, onInfo }) {
  const id = nextId++;
  return new Promise(resolve => {
    waiting.set(id, { resolve, onInfo });
    getWorker().postMessage({ type: 'search', id, fen, moves, level, movetime, depth, useBook });
  });
}
export const LEVEL_NAMES = ['', 'Pawn', 'Knight', 'Bishop', 'Rook', 'Queen', 'King', 'Grandmaster', 'Atlas'];
export const LEVEL_ELO = ['', '~600', '~900', '~1200', '~1450', '~1700', '~1900', '~2100', 'max'];

export function scoreText(score, turn) {
  // score is from side to move; convert to White's view
  const s = turn === 'w' ? score : -score;
  if (Math.abs(s) > 29000) return (s > 0 ? '+M' : '-M') + Math.ceil((30000 - Math.abs(s)) / 2);
  return (s >= 0 ? '+' : '') + (s / 100).toFixed(1);
}
export function evalPct(score, turn) {
  const s = turn === 'w' ? score : -score;
  if (Math.abs(s) > 29000) return s > 0 ? 100 : 0;
  return Math.round(50 + 50 * Math.tanh(s / 600));
}

// ---------- tiny markdown (headings, bold, code, lists, tables, paragraphs)
export function md(src) {
  const lines = src.replace(/\r/g, '').split('\n');
  let html = '', list = null, table = null;
  const inline = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>');
  const flush = () => {
    if (list) { html += `</${list}>`; list = null; }
    if (table) {
      html += '<div class="table-scroll"><table>' + table.map((r, i) => '<tr>' + r.map(c => i ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`).join('') + '</tr>').join('') + '</table></div>';
      table = null;
    }
  };
  for (const raw of lines) {
    const l = raw.trimEnd();
    if (/^\|.*\|$/.test(l)) {
      if (list) { html += `</${list}>`; list = null; }
      if (/^\|[\s:-|]+\|$/.test(l)) continue;
      (table = table || []).push(l.slice(1, -1).split('|').map(c => c.trim()));
      continue;
    }
    let m;
    if ((m = l.match(/^(#{1,3})\s+(.*)/))) { flush(); const n = m[1].length + 1; html += `<h${n}>${inline(m[2])}</h${n}>`; continue; }
    if ((m = l.match(/^\s*[-*]\s+(.*)/))) { if (table) flush(); if (list !== 'ul') { flush(); html += '<ul>'; list = 'ul'; } html += `<li>${inline(m[1])}</li>`; continue; }
    if ((m = l.match(/^\s*\d+\.\s+(.*)/))) { if (table) flush(); if (list !== 'ol') { flush(); html += '<ol>'; list = 'ol'; } html += `<li>${inline(m[1])}</li>`; continue; }
    flush();
    if (l.trim()) html += `<p>${inline(l)}</p>`;
  }
  flush();
  return html;
}
