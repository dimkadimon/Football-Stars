/* Football Stats — application code. No dependencies, no network. */
'use strict';
(function () {

/* ------------------------------------------------------------------ helpers */
const PLAYERS = window.PLAYERS;
const META = window.PLAYER_META;
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nfmt = new Intl.NumberFormat('en-GB');
const nf = n => nfmt.format(n);
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const byId = new Map(PLAYERS.map(p => [p.id, p]));
const initials = name => {
  const parts = name.replace(/[^\p{L}\s'-]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};
const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const niceDate = s => { const d = new Date(s + 'T00:00:00Z'); return isNaN(d) ? s : dateFmt.format(d); };

/* ------------------------------------------------------------------ vocabulary */
const POS = {
  A: { one: 'Attacker', many: 'Attackers', color: '#ff6b6b' },
  M: { one: 'Midfielder', many: 'Midfielders', color: '#ffc857' },
  D: { one: 'Defender', many: 'Defenders', color: '#5ad1ff' },
  G: { one: 'Goalkeeper', many: 'Goalkeepers', color: '#b28dff' }
};
const POS_ORDER = ['A', 'M', 'D', 'G'];
const LINE = {
  GK: ['G', 'Goalkeeper'], SW: ['D', 'Sweeper'], CB: ['D', 'Centre-back'], LB: ['D', 'Left-back'], RB: ['D', 'Right-back'],
  DM: ['M', 'Defensive midfield'], CM: ['M', 'Central midfield'], RM: ['M', 'Right midfield'], LM: ['M', 'Left midfield'], AM: ['M', 'Attacking midfield'],
  LW: ['A', 'Left winger'], RW: ['A', 'Right winger'], SS: ['A', 'Second striker'], CF: ['A', 'Centre-forward']
};
const posOf = p => (p.pc && p.pc.length ? p.pc : [p.p]);

const STATS = [
  { k: 'm', label: 'Matches', long: 'Matches played', get: p => p.m },
  { k: 'g', label: 'Goals', long: 'Goals scored', get: p => p.g },
  { k: 'a', label: 'Assists', long: 'Assists made', get: p => p.a },
  { k: 'h', label: 'Hat-tricks', long: 'Hat-tricks', get: p => p.h },
  { k: 'ls', label: 'Scoring streak', long: 'Longest scoring streak', unit: 'games', get: p => p.ls },
  { k: 'tw', label: 'Tackles won', long: 'Tackles won', get: p => p.tw },
  { k: 'bd', label: 'Ballon d\'Or', long: 'Ballons d\'Or', get: p => p.bd },
  { k: 'ind', label: 'Individual awards', long: 'Individual awards', get: p => (p.it == null ? null : p.it + p.ts) },
  { k: 'tt', label: 'Team trophies', long: 'Team trophies', get: p => p.tt },
  { k: 'cs', label: 'Clean sheets', long: 'Clean sheets', get: p => p.cs },
  { k: 'lg', label: 'Longest goal', long: 'Longest goal', unit: 'm', dec: 2, get: p => (p.lg == null ? null : p.lg) },
  { k: 'min', label: 'Minutes', long: 'Minutes played', get: p => p.min },
  { k: 'pen', label: 'Penalties', long: 'Penalties scored', get: p => p.pen }
];
const UNIT = { m: 'matches', g: 'goals', a: 'assists', h: 'hat-tricks', ls: 'games in a row', tw: 'tackles won', bd: 'awards', ind: 'awards', tt: 'trophies', cs: 'clean sheets', lg: 'metres', min: 'minutes', pen: 'penalties' };
STATS.forEach(s => { s.unitLabel = UNIT[s.k] || ''; });
const STAT = Object.fromEntries(STATS.map(s => [s.k, s]));
const DEFAULT_COLS = ['m', 'g', 'a', 'h', 'tw', 'bd', 'ind', 'tt', 'cs', 'lg'];
const fmtStat = (s, v) => (v == null ? '–' : (s.dec ? v.toFixed(s.dec) : nf(v)) + (s.unit ? ' ' + s.unit : ''));
const fmtCell = (s, v) => (v == null ? '–' : (s.dec ? v.toFixed(s.dec) + ' m' : nf(v)));
// the longest goal: two decimals for a measured record, one for a reported distance, "≈" for an estimate
const fmtGoal = p => (p.lk === 'estimate' ? '≈' + Math.round(p.lg) + ' m' : p.lg.toFixed(p.lk === 'reported' ? 1 : 2) + ' m');
const showStat = (p, s) => (s.k === 'lg' && p.lg != null ? fmtGoal(p) : fmtStat(s, s.get(p)));
const showCell = (p, s) => (s.k === 'lg' && p.lg != null ? fmtGoal(p) : fmtCell(s, s.get(p)));

const KEEP_UPPER = new Set(['UEFA', 'FIFA', 'CONMEBOL', 'CONCACAF', 'AFC', 'OFC', 'MLS', 'NASL', 'MVP', 'VDV', 'TM', 'U15', 'U17', 'U19', 'U20', 'U21', 'FA', 'DFL', 'CAF', 'ISL', 'II', 'III']);
const pretty = s => String(s).toLowerCase()
  .replace(/[\p{L}\p{N}'’-]+/gu, w => w.split(/[-–]/).map(part => (KEEP_UPPER.has(part.toUpperCase()) ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1))).join('-'))
  .replace(/\bOf\b/g, 'of').replace(/\bThe\b/g, 'the').replace(/\bAnd\b/g, 'and').replace(/\bIn\b/g, 'in')
  .replace(/Ballon D['’]or/gi, 'Ballon d\'Or').replace(/\bthe Best\b/g, 'The Best')
  .replace(/^Winner (Ballon d'Or)$/, '$1');
const clubsLine = (p, max) => {
  const out = [];
  p.cl.forEach(c => { const n = c.replace(/^→\s*/, ''); if (out[out.length - 1] !== n) out.push(n); });
  return out.length > max ? out.slice(0, max).join(', ') + ' …' : out.join(', ');
};

/* ------------------------------------------------------------------ state */
const state = {
  tab: 'players', pos: 'all', eras: new Set(), country: 'all', q: '',
  sort: 'm', dir: 'desc', cols: new Set(DEFAULT_COLS), player: null,
  cmp: [null, null]
};
const COUNTRIES = [...new Set(PLAYERS.map(p => p.c))].sort((a, b) => {
  const na = PLAYERS.find(p => p.c === a).cn, nb = PLAYERS.find(p => p.c === b).cn;
  return na.localeCompare(nb);
});
const COUNTRY_NAME = Object.fromEntries(PLAYERS.map(p => [p.c, p.cn]));
const hasData = p => p.tm != null;

function writeHash() {
  const q = new URLSearchParams();
  if (state.tab !== 'players') q.set('tab', state.tab);
  if (state.pos !== 'all') q.set('pos', state.pos);
  if (state.eras.size) q.set('era', [...state.eras].sort().join(','));
  if (state.country !== 'all') q.set('c', state.country);
  if (state.q) q.set('q', state.q);
  if (state.sort !== 'm') q.set('sort', state.sort);
  if (state.dir !== 'desc') q.set('dir', state.dir);
  const cols = DEFAULT_COLS.filter(k => state.cols.has(k)).join(',');
  if (cols !== DEFAULT_COLS.join(',')) q.set('cols', cols);
  if (state.tab === 'compare' && state.cmp[0] != null && state.cmp[1] != null) q.set('vs', state.cmp[0] + '-' + state.cmp[1]);
  if (state.player != null) q.set('player', state.player);
  const s = q.toString();
  const target = s ? '#' + s : location.pathname + location.search;
  if (location.hash !== (s ? '#' + s : '')) history.replaceState(null, '', target);
}

function applyHash() {
  const q = new URLSearchParams(location.hash.replace(/^#/, ''));
  state.tab = ['players', 'compare', 'quiz', 'about'].includes(q.get('tab')) ? q.get('tab') : 'players';
  state.pos = POS[q.get('pos')] ? q.get('pos') : 'all';
  state.eras = new Set((q.get('era') || '').split(',').map(Number).filter(d => META.decades.includes(d)));
  state.country = COUNTRIES.includes(q.get('c')) ? q.get('c') : 'all';
  state.q = q.get('q') || '';
  state.sort = STAT[q.get('sort')] ? q.get('sort') : 'm';
  state.dir = q.get('dir') === 'asc' ? 'asc' : 'desc';
  const cols = q.get('cols') ? q.get('cols').split(',').filter(k => STAT[k]) : DEFAULT_COLS;
  state.cols = new Set(cols.length ? cols : DEFAULT_COLS);
  state.cols.add(state.sort);
  if (q.get('vs')) {
    const [a, b] = q.get('vs').split('-').map(Number);
    if (byId.has(a) && byId.has(b)) state.cmp = [a, b];
  }
  const player = q.has('player') && byId.has(+q.get('player')) ? +q.get('player') : null;
  syncControls();
  renderAll();
  if (player != null) openPlayer(player, true); else closePlayer(true);
}

/* ------------------------------------------------------------------ filtering and sorting */
function filtered() {
  const q = norm(state.q.trim());
  const list = PLAYERS.filter(p => {
    if (state.pos !== 'all' && !posOf(p).includes(state.pos)) return false;
    if (state.eras.size && !p.e.some(d => state.eras.has(d))) return false;
    if (state.country !== 'all' && p.c !== state.country) return false;
    if (q && !(p._s || (p._s = norm(p.n + ' ' + p.cn + ' ' + p.c + ' ' + p.cl.join(' ') + ' ' + (p.pn || '')))).includes(q)) return false;
    return true;
  });
  const s = STAT[state.sort], dir = state.dir === 'asc' ? 1 : -1;
  list.sort((a, b) => {
    const va = s.get(a), vb = s.get(b);
    if (va == null && vb == null) return a.n.localeCompare(b.n);
    if (va == null) return 1;
    if (vb == null) return -1;
    return (va - vb) * dir || a.n.localeCompare(b.n);
  });
  return list;
}

/* ------------------------------------------------------------------ players view */
function buildControls() {
  $('#hero-count').textContent = PLAYERS.length;
  const decades = META.decades;
  $('#facts').innerHTML =
    '<span class="fact"><b>' + PLAYERS.length + '</b> players</span>' +
    '<span class="fact"><b>' + META.countries + '</b> countries</span>' +
    '<span class="fact"><b>' + decades[0] + 's–' + decades[decades.length - 1] + 's</b> · ' + decades.length + ' decades</span>' +
    '<span class="fact"><b>' + STATS.length + '</b> statistics to sort by</span>' +
    '<span class="fact">Built <b>' + esc(META.built) + '</b></span>';
  $('#foot-meta').textContent = PLAYERS.length + ' players · built ' + META.built;

  $('#pos').innerHTML = '<button type="button" data-pos="all">All</button>' + POS_ORDER.map(c =>
    '<button type="button" data-pos="' + c + '" style="--c:' + POS[c].color + '"><span class="dot"></span>' + POS[c].many + '</button>').join('');
  $('#eras').innerHTML = '<span class="lbl">Played in</span><button type="button" class="chip" data-era="all">Any decade</button>' +
    decades.map(d => '<button type="button" class="chip" data-era="' + d + '">' + d + 's</button>').join('');
  $('#country').innerHTML = '<option value="all">All countries</option>' + COUNTRIES.map(c => '<option value="' + c + '">' + esc(COUNTRY_NAME[c]) + '</option>').join('');
  $('#sort').innerHTML = STATS.map(s => '<option value="' + s.k + '">' + esc(s.long) + '</option>').join('');
  $('#cols').innerHTML = STATS.map(s => '<label class="check"><input type="checkbox" data-col="' + s.k + '">' + esc(s.long) + '</label>').join('');

  $('#pos').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; state.pos = b.dataset.pos; changed(); });
  $('#eras').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.era === 'all') state.eras.clear();
    else { const d = +b.dataset.era; if (state.eras.has(d)) state.eras.delete(d); else state.eras.add(d); }
    changed();
  });
  $('#country').addEventListener('change', e => { state.country = e.target.value; changed(); });
  $('#sort').addEventListener('change', e => { state.sort = e.target.value; state.dir = 'desc'; state.cols.add(state.sort); changed(); });
  $('#cols').addEventListener('change', e => {
    const k = e.target.dataset.col; if (!k) return;
    if (e.target.checked) state.cols.add(k);
    else {
      if (state.cols.size === 1) { e.target.checked = true; return; }
      state.cols.delete(k);
      if (state.sort === k) { state.sort = 'm'; state.dir = 'desc'; state.cols.add('m'); }
    }
    changed();
  });
  const q = $('#q');
  q.addEventListener('input', () => { state.q = q.value; $('#searchbox').classList.toggle('has', !!q.value); changed(); });
  $('#qclear').addEventListener('click', () => { q.value = ''; state.q = ''; $('#searchbox').classList.remove('has'); changed(); q.focus(); });
  const reset = () => { state.pos = 'all'; state.eras.clear(); state.country = 'all'; state.q = ''; q.value = ''; $('#searchbox').classList.remove('has'); changed(); };
  $('#reset').addEventListener('click', reset);
  $('#empty-reset').addEventListener('click', reset);
  $('#head').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !b.dataset.sort) return;
    if (state.sort === b.dataset.sort) state.dir = state.dir === 'desc' ? 'asc' : 'desc';
    else { state.sort = b.dataset.sort; state.dir = 'desc'; }
    changed();
  });
  $('#rows').addEventListener('click', e => { const tr = e.target.closest('tr'); if (tr) openPlayer(+tr.dataset.id); });
  $('#rows').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const tr = e.target.closest('tr'); if (tr) { e.preventDefault(); openPlayer(+tr.dataset.id); } } });
  $('#podium').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) openPlayer(+b.dataset.id); });
  $('#chart').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) openPlayer(+b.dataset.id); });
  $('#random').addEventListener('click', () => { const list = filtered(); openPlayer(list[Math.floor(Math.random() * list.length)].id); });
}

function syncControls() {
  $$('#pos button').forEach(b => { const on = b.dataset.pos === state.pos; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $$('#eras button').forEach(b => { const on = b.dataset.era === 'all' ? !state.eras.size : state.eras.has(+b.dataset.era); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#country').value = state.country;
  $('#sort').value = state.sort;
  $('#q').value = state.q;
  $('#searchbox').classList.toggle('has', !!state.q);
  $$('#cols input').forEach(i => { i.checked = state.cols.has(i.dataset.col); i.disabled = i.dataset.col === state.sort; });
  $$('.tabs a').forEach(a => { const on = a.dataset.tab === state.tab; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $$('.view').forEach(v => { v.hidden = v.id !== 'view-' + state.tab; });
}

function changed() { syncControls(); renderAll(); writeHash(); }

function renderPlayers() {
  const list = filtered();
  const s = STAT[state.sort];
  $('#count').innerHTML = '<b>' + list.length + '</b> of ' + PLAYERS.length + ' players';

  // podium and chart always show the leaders of the chosen statistic, whatever the table order
  const leaders = list.filter(p => s.get(p) != null).sort((a, b) => s.get(b) - s.get(a) || a.n.localeCompare(b.n));
  const max = leaders.length ? s.get(leaders[0]) : 0;
  $('#podium-title').innerHTML = 'Leaders · ' + esc(s.long) + ' <span>' + (state.pos === 'all' ? 'all positions' : POS[state.pos].many.toLowerCase()) + (state.eras.size ? ', ' + [...state.eras].sort().join(' + ') : '') + '</span>';
  const medals = ['🥇', '🥈', '🥉'];
  $('#podium').innerHTML = leaders.slice(0, 3).map((p, i) =>
    '<button type="button" class="pod' + (i === 0 ? ' first' : '') + '" data-id="' + p.id + '">' +
    '<span class="medal">' + medals[i] + '</span>' +
    '<span class="who"><span class="nm">' + esc(p.n) + '</span><span class="sub">' + esc(p.cn) + ' · ' + POS[p.p].one + ' · ' + p.y[0] + '–' + p.y[1] + '</span></span>' +
    '<span><span class="val">' + (s.k === 'lg' ? fmtGoal(p) : nf(s.get(p))) + '</span><span class="unit">' + (s.unitLabel || '') + '</span></span>' +
    '</button>').join('') || '<div class="empty">No player has a value for this statistic under these filters.</div>';

  $('#chart-sub').textContent = s.long.toLowerCase() + (list.length < PLAYERS.length ? ' · ' + list.length + ' players shown' : '');
  $('#chart').innerHTML = leaders.slice(0, 10).map((p, i) => {
    const v = s.get(p);
    return '<button type="button" class="bar-row" data-id="' + p.id + '"><span class="rk">' + (i + 1) + '</span><span class="nm">' + esc(p.n) + '</span>' +
      '<span class="track"><i style="width:' + (max ? Math.max(1, 100 * v / max) : 0).toFixed(1) + '%"></i></span><span class="v">' + showStat(p, s) + '</span></button>';
  }).join('');

  // table
  const cols = STATS.filter(x => state.cols.has(x.k));
  $('#head').innerHTML = '<th><button type="button" tabindex="-1">#</button></th><th><button type="button" tabindex="-1">Player</button></th>' +
    cols.map(x => '<th class="' + (x.k === state.sort ? 'sorted ' + (state.dir === 'asc' ? 'asc' : 'desc') : 'col-sec') + '">' +
      '<button type="button" data-sort="' + x.k + '" title="Sort by ' + esc(x.long) + '">' + esc(x.label) + '</button></th>').join('');
  const colMax = {};
  cols.forEach(x => { colMax[x.k] = Math.max(0, ...list.map(p => x.get(p) || 0)); });
  $('#rows').innerHTML = list.map((p, i) => {
    const extra = posOf(p).filter(c => c !== p.p).map(c => '<span class="pos" style="--c:' + POS[c].color + '" title="Also played as ' + POS[c].one.toLowerCase() + '">' + c + '</span>').join('');
    const thin = hasData(p) && p.tm < 0.6 * p.m;
    const sub = '<span class="cc">' + p.c + '</span> ' + esc(p.cn) + ' · ' + p.y[0] + '–' + p.y[1] + (p.ps ? ' · ' + esc(p.ps) : '') + (thin ? ' · <span class="warn" title="The match list holds ' + nf(p.tm) + ' of ' + nf(p.m) + ' career matches">partial match list</span>' : '');
    return '<tr data-id="' + p.id + '" tabindex="0" aria-label="' + esc(p.n) + ', ' + POS[p.p].one.toLowerCase() + '">' +
      '<td class="rk">' + (i + 1) + '</td>' +
      '<td class="pl"><div class="row1"><span class="avatar" style="--c:' + POS[p.p].color + '">' + esc(initials(p.n)) + '</span>' +
      '<div style="min-width:0"><div class="nm">' + esc(p.n) + ' <span class="pos" style="--c:' + POS[p.p].color + '" title="' + POS[p.p].one + '">' + p.p + '</span>' + extra + '</div><div class="sub">' + sub + '</div></div></div></td>' +
      cols.map(x => {
        const v = x.get(p);
        const cls = x.k === state.sort ? 'sorted' : 'col-sec';
        if (v == null) return '<td class="' + cls + '"><span class="dash">–</span></td>';
        const bar = x.k === state.sort && colMax[x.k] > 0 ? '<i class="mini" style="width:' + (100 * v / colMax[x.k]).toFixed(1) + '%"></i>' : '';
        return '<td class="' + cls + '">' + showCell(p, x) + bar + '</td>';
      }).join('') + '</tr>';
  }).join('');
  $('#empty').hidden = list.length > 0;
  $('#table').hidden = list.length === 0;
  $('#tablenote').innerHTML = 'Sorted by <b>' + esc(s.long.toLowerCase()) + '</b>, ' + (state.dir === 'desc' ? 'largest first' : 'smallest first') + '. “–” means the source has no value. ' +
    (cols.some(x => x.k === 'tw') ? 'Tackles are counted from 2018 onwards. ' : '') + 'Click a player for the full card and the sources.';
}

function renderAll() {
  if (state.tab === 'players') renderPlayers();
  if (state.tab === 'compare') renderCompare();
  if (state.tab === 'quiz') renderQuiz();
  if (state.tab === 'about') renderAbout();
}

/* ------------------------------------------------------------------ player card */
function tile(label, value, detail, hl) {
  return '<div class="tile' + (hl ? ' hl' : '') + '"><div class="k">' + label + '</div><div class="v">' + value + '</div>' + (detail ? '<div class="k" style="margin-top:3px">' + detail + '</div>' : '') + '</div>';
}

function openPlayer(id, fromHash) {
  const p = byId.get(id);
  if (!p) return;
  const wasOpen = state.player != null;
  state.player = id;
  const c = POS[p.p].color;
  $('#m-avatar').textContent = initials(p.n);
  $('#m-avatar').style.setProperty('--c', c);
  $('#m-name').textContent = p.n;
  $('#m-meta').innerHTML = '<span class="cc">' + p.c + '</span> ' + esc(p.cn) + ' · <span class="pos" style="--c:' + c + '">' + POS[p.p].one + '</span> ' +
    (p.pn ? esc(p.pn) : '') + ' · ' + p.y[0] + '–' + p.y[1] + (p.b ? ' · born ' + p.b : '');
  $('#m-wiki').href = 'https://en.wikipedia.org/wiki/' + encodeURIComponent(p.w.replace(/ /g, '_'));
  $('#m-tm').href = 'https://www.transfermarkt.com/-/profil/spieler/' + encodeURIComponent(p.t);

  const s = STAT[state.sort];
  const tiles = [];
  tiles.push(tile('Matches', nf(p.m), nf(p.cm) + ' club + ' + nf(p.im) + ' country', s.k === 'm'));
  tiles.push(tile('Goals', nf(p.g), nf(p.cg) + ' club + ' + nf(p.ig) + ' country', s.k === 'g'));
  if (p.a != null) tiles.push(tile('Assists', nf(p.a), 'in ' + nf(p.tm) + ' listed matches', s.k === 'a'));
  if (p.h != null) tiles.push(tile('Hat-tricks', nf(p.h), '3+ goals in a match', s.k === 'h'));
  if (p.ls != null) tiles.push(tile('Scoring streak', p.ls + ' <small>games</small>', p.lsd ? p.lsd[2] + ' goals, ' + niceDate(p.lsd[0]) + ' – ' + niceDate(p.lsd[1]) : '', s.k === 'ls'));
  if (p.tw != null) tiles.push(tile('Tackles won', nf(p.tw), 'of ' + nf(p.tk) + (p.ty ? ', since ' + p.ty : ''), s.k === 'tw'));
  if (p.bd != null) tiles.push(tile('Ballon d\'Or', nf(p.bd), p.bd === 1 ? 'award' : 'awards', s.k === 'bd'));
  if (p.it != null) tiles.push(tile('Individual awards', nf(p.it + p.ts), p.ts ? p.it + ' awards + ' + p.ts + ' top-scorer' : 'not counting the Ballon d\'Or', s.k === 'ind'));
  if (p.tt != null) tiles.push(tile('Team trophies', nf(p.tt), 'senior titles', s.k === 'tt'));
  if (p.cs != null) tiles.push(tile('Clean sheets', nf(p.cs), '60+ minutes, no goal conceded', s.k === 'cs'));
  if (p.lg != null) tiles.push(tile('Longest goal', fmtGoal(p), { record: 'Guinness World Record', reported: 'reported distance', estimate: 'estimate' }[p.lk] || '', s.k === 'lg'));
  if (p.pen != null) tiles.push(tile('Penalties', nf(p.pen), 'scored', s.k === 'pen'));
  if (p.min != null) tiles.push(tile('Minutes', nf(p.min), 'about ' + nf(Math.round(p.min / 90)) + ' full matches', s.k === 'min'));

  let notes = '';
  if (!hasData(p)) notes += '<div class="note info">No match list was available for this player, so assists, hat-tricks, tackles and the other match-list statistics are empty.</div>';
  else {
    if (p.sc !== 'all') notes += '<div class="note">Matches and goals are the infobox totals of the article (league matches, sometimes with state leagues) plus the national team. No complete all-competitions career table was found, so cup and continental matches may be missing.</div>';
    if (p.tm < 0.6 * p.m) notes += '<div class="note">The match list holds ' + nf(p.tm) + ' of the ' + nf(p.m) + ' career matches (' + Math.round(100 * p.tm / p.m) + '%). Assists, hat-tricks, the scoring streak, tackles, penalties and minutes are counted in those ' + nf(p.tm) + ' matches only, so they are a floor, not a career total.</div>';
    else notes += '<div class="note info">Assists, hat-tricks, the scoring streak, tackles, penalties and minutes are counted in the ' + nf(p.tm) + ' matches of the match list.</div>';
  }
  if (p.lg != null) notes += '<div class="note info"><b>Longest goal:</b> ' + esc(p.lgn) + '. ' + (p.lgs ? '<a href="' + esc(p.lgs) + '" target="_blank" rel="noopener">Source ↗</a>' : '') + '</div>';

  let posHtml = '';
  if (p.pp && p.pp.length) {
    posHtml = '<h3>Positions <span style="text-transform:none;letter-spacing:0;font-weight:500">· share of the ' + nf(p.pq || 0) + ' matches that list a position</span></h3><div class="posbar">' + p.pp.map(x => { const l = LINE[x[0]] || ['M', x[0]]; return '<i style="width:' + Math.max(1, x[1]) + '%;background:' + POS[l[0]].color + '" title="' + esc(l[1]) + ' ' + x[1] + '%"></i>'; }).join('') + '</div>' +
      '<div class="legend">' + p.pp.map(x => { const l = LINE[x[0]] || ['M', x[0]]; return '<span><b style="color:' + POS[l[0]].color + '">●</b> ' + esc(l[1]) + ' <b>' + x[1] + '%</b></span>'; }).join('') + '</div>';
  }

  let timeHtml = '';
  if (p.yr && p.yr.length > 1) {
    const maxM = Math.max(...p.yr.map(y => y[1])) || 1;
    timeHtml = '<h3>Matches and goals by year <span style="text-transform:none;letter-spacing:0;font-weight:500">· the bar is matches, the bright foot is goals</span></h3>' +
      '<div class="timeline">' + p.yr.map(y => '<div class="col" title="' + y[0] + ': ' + nf(y[1]) + ' matches, ' + nf(y[2]) + ' goals"><i style="height:' + (100 * y[1] / maxM).toFixed(1) + '%"><i class="g" style="height:' + (y[1] ? Math.min(100, 100 * y[2] / y[1]) : 0).toFixed(1) + '%"></i></i></div>').join('') + '</div>' +
      '<div class="axis"><span>' + p.yr[0][0] + '</span><span>' + p.yr[p.yr.length - 1][0] + '</span></div>';
  }

  let trophyHtml = '';
  if (p.tr && p.tr.length) {
    const groups = [['bd', 'Ballon d\'Or'], ['ind', 'Individual awards'], ['ts', 'Top-scorer awards'], ['team', 'Team trophies']];
    trophyHtml = '<h3>Trophy cabinet</h3>' + groups.map(g => {
      const items = p.tr.filter(t => t[2] === g[0]);
      if (!items.length) return '';
      const total = items.reduce((a, t) => a + t[1], 0);
      return '<div class="legend" style="margin:10px 0 6px"><span><b>' + g[1] + '</b> · ' + total + '</span></div><div class="trophies">' +
        items.slice().sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(t => '<div class="trophy"><b>' + t[1] + '×</b><span>' + esc(pretty(t[0])) + '</span></div>').join('') + '</div>';
    }).join('');
  } else if (hasData(p)) trophyHtml = '<h3>Trophy cabinet</h3><p class="count">No senior titles are listed for this player.</p>';

  const era = '<h3>Career</h3><div class="tags"><span class="tag">' + p.y[0] + '–' + p.y[1] + '</span>' +
    p.e.map(d => '<span class="tag dec">' + d + 's</span>').join('') + '<span class="tag">' + esc(clubsLine(p, 8)) + '</span></div>';

  $('#m-body').innerHTML = '<div class="tiles">' + tiles.join('') + '</div>' + notes + era + posHtml + timeHtml + trophyHtml;
  $('#modal').hidden = false;
  document.body.style.overflow = 'hidden';
  if (!fromHash) writeHash();
  updateNav();
  if (!wasOpen) $('#m-close').focus();
}

function updateNav() {
  const list = filtered();
  let i = list.findIndex(p => p.id === state.player);
  let pool = list;
  if (i < 0) { pool = PLAYERS; i = pool.findIndex(p => p.id === state.player); }
  $('#m-prev').disabled = i <= 0;
  $('#m-next').disabled = i < 0 || i >= pool.length - 1;
  $('#m-prev').onclick = () => { if (i > 0) openPlayer(pool[i - 1].id); };
  $('#m-next').onclick = () => { if (i >= 0 && i < pool.length - 1) openPlayer(pool[i + 1].id); };
}

function closePlayer(fromHash) {
  if (state.player == null) return;
  state.player = null;
  $('#modal').hidden = true;
  document.body.style.overflow = '';
  if (!fromHash) { writeHash(); const tr = $('#rows tr[data-id]'); if (tr && state.tab === 'players') tr.focus({ preventScroll: true }); }
}

function setupModal() {
  $('#m-close').addEventListener('click', () => closePlayer());
  $('#modal').addEventListener('mousedown', e => { if (e.target === $('#modal')) closePlayer(); });
  $('#m-compare').addEventListener('click', () => {
    const id = state.player;
    closePlayer();
    state.tab = 'compare';
    const other = state.cmp[0] === id ? state.cmp[1] : state.cmp[0];
    const rival = PLAYERS.filter(p => p.id !== id && p.p === byId.get(id).p).sort((x, y) => y.m - x.m)[0];
    state.cmp = [id, other != null && other !== id ? other : rival.id];
    syncControls(); renderAll(); writeHash();
    const input = $('#pickB');
    if (state.cmp[1] == null) input.value = '';
    input.focus(); input.select();
  });
  $('#modal').addEventListener('keydown', e => {
    if (e.key === 'Tab') {
      const f = $$('button, a[href], [tabindex]:not([tabindex="-1"])', $('#sheet')).filter(x => !x.disabled && x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
}

/* ------------------------------------------------------------------ compare */
const CMP_A = '#c6f432', CMP_B = '#ff8a5b';

function radar(a, b) {
  const gk = a.p === 'G' && b.p === 'G';
  const trophies = p => (p.bd || 0) + (p.it || 0) + (p.ts || 0) + (p.tt || 0);
  const axes = [
    { label: 'Matches', va: a.m, vb: b.m },
    { label: 'Goals', va: a.g, vb: b.g },
    { label: 'Assists', va: a.a || 0, vb: b.a || 0 },
    { label: 'Hat-tricks', va: a.h || 0, vb: b.h || 0 },
    { label: 'Trophies', va: trophies(a), vb: trophies(b) },
    gk ? { label: 'Clean sheets', va: a.cs || 0, vb: b.cs || 0 } : { label: 'Tackles won', va: a.tw || 0, vb: b.tw || 0 }
  ];
  const W = 440, H = 396, cx = 220, cy = 178, R = 112, n = axes.length;
  const pt = (i, r) => { const an = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + r * Math.cos(an), cy + r * Math.sin(an)]; };
  const P = xy => xy.map(v => v.toFixed(1)).join(',');
  let svg = '<svg class="radar" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Radar chart of ' + esc(a.n) + ' and ' + esc(b.n) + '">' +
    '<g transform="translate(' + (cx - 150) + ' ' + (H - 14) + ')" class="radar-key">' +
    '<rect x="0" y="-9" width="12" height="12" rx="3" fill="' + CMP_A + '"/><text x="18" y="1">' + esc(a.n) + '</text>' +
    '<rect x="150" y="-9" width="12" height="12" rx="3" fill="' + CMP_B + '"/><text x="168" y="1">' + esc(b.n) + '</text></g>';
  [0.25, 0.5, 0.75, 1].forEach(f => { svg += '<polygon points="' + axes.map((_, i) => P(pt(i, R * f))).join(' ') + '" fill="none" stroke="rgba(255,255,255,.13)"/>'; });
  axes.forEach((ax, i) => {
    const [x, y] = pt(i, R), [lx, ly] = pt(i, R + 24);
    const anchor = i === 0 || i === n / 2 ? 'middle' : (i < n / 2 ? 'start' : 'end');
    svg += '<line x1="' + cx + '" y1="' + cy + '" x2="' + x.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="rgba(255,255,255,.13)"/>' +
      '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="' + anchor + '" dominant-baseline="middle" class="rl">' + ax.label + '</text>';
  });
  const poly = (key, color) => '<polygon points="' + axes.map((ax, i) => { const m = Math.max(ax.va, ax.vb) || 1; return P(pt(i, R * Math.max(0, ax[key]) / m)); }).join(' ') + '" fill="' + color + '" fill-opacity=".2" stroke="' + color + '" stroke-width="2.2" stroke-linejoin="round"/>';
  svg += poly('vb', CMP_B) + poly('va', CMP_A);
  axes.forEach((ax, i) => {
    const m = Math.max(ax.va, ax.vb) || 1;
    const [xa, ya] = pt(i, R * Math.max(0, ax.va) / m), [xb, yb] = pt(i, R * Math.max(0, ax.vb) / m);
    svg += '<circle cx="' + xa.toFixed(1) + '" cy="' + ya.toFixed(1) + '" r="3.5" fill="' + CMP_A + '"/><circle cx="' + xb.toFixed(1) + '" cy="' + yb.toFixed(1) + '" r="3.5" fill="' + CMP_B + '"/>';
  });
  return svg + '</svg>';
}

function renderCompare() {
  const a = byId.get(state.cmp[0]), b = byId.get(state.cmp[1]);
  $('#pickA').value = a ? a.n : '';
  $('#pickB').value = b ? b.n : '';
  if (!a || !b) {
    $('#cmp').innerHTML = '<div class="card"><p class="count" style="margin:0">Choose two players above to see the comparison.</p></div>';
    return;
  }
  let wa = 0, wb = 0;
  const rows = STATS.map(s => ({ s, va: s.get(a), vb: s.get(b) })).filter(r => r.va != null || r.vb != null);
  rows.forEach(r => { if (r.va != null && r.vb != null && r.va !== r.vb) { if (r.va > r.vb) wa++; else wb++; } });
  const side = (p, cls) => '<div class="cmp-side ' + cls + '"><span class="avatar lg" style="--c:' + POS[p.p].color + '">' + esc(initials(p.n)) + '</span><div><h3><button type="button" class="linkish name" data-id="' + p.id + '" style="font-size:inherit;color:inherit;text-decoration:none">' + esc(p.n) + '</button></h3>' +
    '<div class="sub"><span class="cc">' + p.c + '</span> ' + esc(p.cn) + ' · ' + POS[p.p].one + ' · ' + p.y[0] + '–' + p.y[1] + '</div></div></div>';
  const verdict = wa === wb
    ? 'Evenly matched: each leads in <b>' + wa + '</b> statistics.'
    : '<b>' + wa + ' – ' + wb + '</b> · ' + esc(wa > wb ? a.n : b.n) + ' leads in ' + Math.max(wa, wb) + ' of ' + (wa + wb) + ' statistics.';
  $('#cmp').innerHTML =
    '<div class="card"><div class="cmp-head">' + side(a, 'a') + '<div class="vs">vs</div>' + side(b, 'b') + '</div>' +
    '<div class="verdict">' + verdict + '</div>' + radar(a, b) +
    '<div class="cmp-grid">' + rows.map(r => {
      const max = Math.max(r.va || 0, r.vb || 0) || 1;
      const ca = r.va == null ? '' : (r.vb == null || r.va > r.vb ? ' win' : (r.va < r.vb ? ' lose' : ''));
      const cb = r.vb == null ? '' : (r.va == null || r.vb > r.va ? ' win' : (r.vb < r.va ? ' lose' : ''));
      return '<div class="rowline"><div class="val a' + ca + '">' + showStat(a, r.s) + '</div><div class="mid">' + esc(r.s.long) + '</div><div class="val' + cb + '">' + showStat(b, r.s) + '</div></div>' +
        '<div class="rowline"><div class="bar a"><i style="width:' + (r.va == null ? 0 : 100 * r.va / max).toFixed(1) + '%;background:' + CMP_A + '"></i></div><div></div><div class="bar"><i style="width:' + (r.vb == null ? 0 : 100 * r.vb / max).toFixed(1) + '%;background:' + CMP_B + '"></i></div></div>';
    }).join('') + '</div>' +
    '<p class="count" style="margin:14px 0 0">Each row is scaled to the larger of the two values. “–” means the source has no value. Tackles are counted from 2018 onwards; match-list statistics are a floor for players whose list is incomplete (the player card says how complete it is).</p></div>';
}

function setupCompare() {
  const setup = (inputId, sugId, slot) => {
    const input = $('#' + inputId), sug = $('#' + sugId);
    let active = -1;
    const items = () => $$('button', sug);
    const draw = () => {
      const q = norm(input.value.trim());
      const cur = byId.get(state.cmp[slot]);
      const list = (q ? PLAYERS.filter(p => (p._s || (p._s = norm(p.n + ' ' + p.cn + ' ' + p.cl.join(' ')))).includes(q)) : PLAYERS.slice().sort((x, y) => y.m - x.m))
        .filter(p => !cur || p.id !== cur.id || q)
        .slice(0, 8);
      active = -1;
      sug.innerHTML = list.map(p => '<button type="button" role="option" data-id="' + p.id + '"><span class="avatar" style="--c:' + POS[p.p].color + '">' + esc(initials(p.n)) + '</span><span><b>' + esc(p.n) + '</b><br><small>' + esc(p.cn) + ' · ' + POS[p.p].one + ' · ' + p.y[0] + '–' + p.y[1] + '</small></span></button>').join('');
      sug.hidden = !list.length;
    };
    const choose = id => { state.cmp[slot] = id; sug.hidden = true; renderCompare(); writeHash(); };
    input.addEventListener('focus', () => { input.select(); draw(); });
    input.addEventListener('input', draw);
    input.addEventListener('keydown', e => {
      const its = items();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!its.length) return;
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length;
        its.forEach((b, i) => b.classList.toggle('active', i === active));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (active >= 0 && its[active]) choose(+its[active].dataset.id);
        else if (its.length === 1) choose(+its[0].dataset.id);
      } else if (e.key === 'Escape') sug.hidden = true;
    });
    input.addEventListener('blur', () => setTimeout(() => { sug.hidden = true; }, 150));
    sug.addEventListener('mousedown', e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); choose(+b.dataset.id); } });
  };
  setup('pickA', 'sugA', 0);
  setup('pickB', 'sugB', 1);
  $('#swap').addEventListener('click', () => { state.cmp = [state.cmp[1], state.cmp[0]]; renderCompare(); writeHash(); });
  $('#randompair').addEventListener('click', () => {
    const pool = PLAYERS.filter(hasData);
    const a = pool[Math.floor(Math.random() * pool.length)];
    const same = pool.filter(p => p.id !== a.id && p.p === a.p);
    const b = same[Math.floor(Math.random() * same.length)];
    state.cmp = [a.id, b.id]; renderCompare(); writeHash();
  });
  $('#copycmp').addEventListener('click', () => {
    const done = () => { $('#copy-msg').textContent = 'Link copied'; setTimeout(() => { $('#copy-msg').textContent = ''; }, 2000); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(location.href).then(done, () => { $('#copy-msg').textContent = location.href; });
    else { $('#copy-msg').textContent = location.href; }
  });
  $('#cmp').addEventListener('click', e => { const b = e.target.closest('button.name'); if (b) openPlayer(+b.dataset.id); });
}

/* ------------------------------------------------------------------ quiz */
const quiz = { score: 0, streak: 0, best: 0, q: null };

function quizClues(p) {
  const out = [];
  out.push('A <b>' + POS[p.p].one.toLowerCase() + '</b>' + (p.pn ? ' (' + esc(p.pn.toLowerCase()) + ')' : '') + ' who played <b>' + p.y[0] + '–' + p.y[1] + '</b>.');
  out.push('Represented <b>' + esc(p.cn) + '</b>.');
  out.push('Clubs: <b>' + esc(clubsLine(p, 6)) + '</b>.');
  out.push('<b>' + nf(p.m) + '</b> matches and <b>' + nf(p.g) + '</b> goals' + (p.a != null ? ', <b>' + nf(p.a) + '</b> assists' : '') + '.');
  const bits = [];
  if (p.bd) bits.push('<b>' + p.bd + '×</b> Ballon d\'Or');
  if (p.tt) bits.push('<b>' + p.tt + '</b> team trophies');
  if (p.h) bits.push('<b>' + p.h + '</b> hat-tricks');
  if (p.p === 'G' && p.cs != null) bits.push('<b>' + nf(p.cs) + '</b> clean sheets');
  if (p.tw) bits.push('<b>' + nf(p.tw) + '</b> tackles won');
  out.push(bits.length ? bits.join(', ') + '.' : 'No senior titles on the list.');
  return out;
}

function quizNew() {
  const pool = PLAYERS.filter(p => hasData(p) && p.m >= 150 && p.cl.length);
  const p = pool[Math.floor(Math.random() * pool.length)];
  const same = shuffle(pool.filter(o => o.id !== p.id && o.p === p.p && o.e.some(d => p.e.includes(d))));
  const others = (same.length >= 3 ? same : shuffle(pool.filter(o => o.id !== p.id && o.p === p.p))).slice(0, 3);
  quiz.q = { p, clues: quizClues(p), options: shuffle([p].concat(others)), shown: 3, over: false, tried: [], points: 0 };
  renderQuiz();
}

function quizAnswer(i) {
  const q = quiz.q;
  if (!q || q.over || q.tried.includes(i)) return;
  const chosen = q.options[i];
  if (chosen.id === q.p.id) {
    q.over = true;
    q.points = Math.max(1, 6 - q.shown);
    quiz.score += q.points; quiz.streak++; quiz.best = Math.max(quiz.best, quiz.streak);
  } else {
    q.tried.push(i);
    if (q.shown < q.clues.length) q.shown++;
    else { q.over = true; quiz.streak = 0; }
  }
  renderQuiz();
}

function renderQuiz() {
  $('#quiz-score').textContent = quiz.score;
  $('#quiz-streak').textContent = quiz.streak;
  $('#quiz-best').textContent = quiz.best;
  if (!quiz.q) return quizNew();
  const q = quiz.q;
  $('#quiz-clues').innerHTML = q.clues.slice(0, q.shown).map(c => '<li>' + c + '</li>').join('');
  $('#quiz-answers').innerHTML = q.options.map((o, i) =>
    '<button type="button" class="btn answer' + (q.tried.includes(i) ? ' wrong' : '') + (q.over && o.id === q.p.id ? ' right' : '') + '" data-i="' + i + '"' + (q.over || q.tried.includes(i) ? ' disabled' : '') + '><kbd>' + (i + 1) + '</kbd> ' + esc(o.n) + '</button>').join('');
  let res = '';
  if (q.over) {
    const p = q.p;
    const head = q.points ? '✅ <b>' + esc(p.n) + '</b> — +' + q.points + (q.points === 1 ? ' point' : ' points') : '❌ It was <b>' + esc(p.n) + '</b>';
    res = head + ' · ' + nf(p.m) + ' matches, ' + nf(p.g) + ' goals' + (p.bd ? ', ' + p.bd + '× Ballon d\'Or' : '') + ' · ' + esc(p.cn) + ', ' + p.y[0] + '–' + p.y[1] +
      ' <button type="button" class="btn primary" id="quiz-next" style="margin-left:8px">Next question <kbd>Enter</kbd></button>';
  } else if (q.tried.length) res = 'Not quite — one more clue.';
  $('#quiz-result').innerHTML = res;
}

function setupQuiz() {
  $('#quiz-answers').addEventListener('click', e => { const b = e.target.closest('button.answer'); if (b) quizAnswer(+b.dataset.i); });
  $('#quiz-result').addEventListener('click', e => { if (e.target.closest('#quiz-next')) quizNew(); });
  $('#quiz-skip').addEventListener('click', () => { if (quiz.q && !quiz.q.over) { quiz.q.over = true; quiz.q.points = 0; quiz.streak = 0; renderQuiz(); } });
  $('#quiz-reset').addEventListener('click', () => { quiz.score = 0; quiz.streak = 0; quizNew(); });
}

/* ------------------------------------------------------------------ about */
function renderAbout() {
  const leagueOnly = PLAYERS.filter(p => p.sc !== 'all');
  const withData = PLAYERS.filter(hasData);
  const thin = withData.filter(p => p.tm < 0.6 * p.m).sort((a, b) => a.tm / a.m - b.tm / b.m);
  const tackleFrom = Math.min(...withData.filter(p => p.ty).map(p => p.ty));
  const lg = PLAYERS.filter(p => p.lg != null).sort((a, b) => b.lg - a.lg);
  $('#coverage').innerHTML =
    '<li><b>Matches and goals</b> come from Wikipedia. For <b>' + (PLAYERS.length - leagueOnly.length) + '</b> players the career table covers every competition. For <b>' + leagueOnly.length + '</b> the article has no career table, or its table is less complete than the infobox' +
    (leagueOnly.length ? ' (' + leagueOnly.map(p => esc(p.n)).join(', ') + ')' : '') + ', so their matches and goals are the infobox totals — league matches, sometimes with state leagues — plus the national team; cup and continental matches may be missing. The player card says which case applies.</li>' +
    '<li><b>Assists, hat-tricks, scoring streak, tackles, clean sheets, penalties and minutes</b> are counted in the matches of the player\'s Transfermarkt match list. The lists are complete for recent players and thin for older ones' +
    (thin.length ? ': ' + thin.slice(0, 5).map(p => esc(p.n) + ' has ' + nf(p.tm) + ' of ' + nf(p.m)).join(', ') + (thin.length > 5 ? ' and ' + (thin.length - 5) + ' more' : '') : '') +
    '. A row marked <span class="warn">partial match list</span> and the player card show when a list holds less than 60% of the career. For those players the numbers are a floor, not a career total.</li>' +
    '<li><b>Tackles</b> were not recorded before ' + (isFinite(tackleFrom) ? tackleFrom : 2018) + '. The figure covers the seasons from the first one with tackle data (the card gives the year) and cannot be compared with matches or goals.</li>' +
    '<li><b>Longest goal</b> is the distance of one famous long-range goal, and only players with such a goal have a value' + (lg.length ? ': ' + lg.map(p => esc(p.n) + ' (' + fmtGoal(p).replace(' m', '') + ' m, ' + ({ record: 'Guinness record', reported: 'reported', estimate: 'estimate' }[p.lk] || '') + ')').join(', ') : '') + '. The card names the match and links the source. Everyone else shows “–”.</li>' +
    '<li><b>Titles</b> follow Transfermarkt\'s titles page. Youth titles, second-tier titles and Olympic medals are left out. A zero can mean “none in the list” rather than “none in the career”.</li>' +
    '<li><b>Positions</b> come from the position recorded in each match of the match list, not from the article text. The tag is the line played most; the card shows the share of each line.</li>';

  const extra = { name: 'Wikidata', url: 'https://www.wikidata.org', licence: 'CC0', for: 'Transfermarkt identifiers, birth dates and citizenships' };
  $('#srcs').innerHTML = META.sources.concat([extra]).map(s =>
    '<div class="card"><h3><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.name) + ' ↗</a></h3><p><b>Used for:</b> ' + esc(s.for) + '. <b>Terms:</b> ' + esc(s.licence) + '.</p></div>').join('');
}

/* ------------------------------------------------------------------ keyboard and routing */
function setupKeys() {
  document.addEventListener('keydown', e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (e.key === 'Escape') { if (state.player != null) { closePlayer(); e.preventDefault(); } return; }
    if (state.player != null) {
      if (e.key === 'ArrowLeft') { $('#m-prev').click(); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { $('#m-next').click(); e.preventDefault(); }
      return;
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '/') { if (state.tab !== 'players') { state.tab = 'players'; syncControls(); renderAll(); writeHash(); } $('#q').focus(); e.preventDefault(); }
    else if (e.key === 'r' || e.key === 'R') $('#random').click();
    else if (state.tab === 'quiz' && quiz.q) {
      if (/^[1-4]$/.test(e.key)) quizAnswer(+e.key - 1);
      else if ((e.key === 'Enter' || e.key === 'n' || e.key === 'N') && quiz.q.over) quizNew();
    }
  });
  window.addEventListener('hashchange', applyHash);
  $$('.tabs a, .brand').forEach(a => a.addEventListener('click', e => {
    // plain left click: switch tab without a page jump
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const tab = a.dataset.tab;
    if (state.tab === tab && state.player == null) return;
    if (state.player != null) closePlayer(true);
    state.tab = tab;
    syncControls(); renderAll(); writeHash();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }));
}

/* ------------------------------------------------------------------ start */
buildControls();
setupModal();
setupCompare();
setupQuiz();
setupKeys();
const first = n => { const p = PLAYERS.find(x => x.n === n); return p ? p.id : PLAYERS[0].id; };
state.cmp = [first('Lionel Messi'), first('Cristiano Ronaldo')];
if (!location.hash) { syncControls(); renderAll(); }
else applyHash();

})();
