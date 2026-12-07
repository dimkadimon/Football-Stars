/* Football Stars — application code. No dependencies, no network. */
'use strict';
(function () {

/* ------------------------------------------------------------------ helpers */
const PLAYERS = window.PLAYERS;
const META = window.PLAYER_META;
const FLAGS = window.FLAGS || {};
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nfmt = new Intl.NumberFormat('en-GB');
const nf = n => nfmt.format(n);
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const key = s => norm(s).replace(/[^a-z0-9]+/g, ' ').trim();          // "Côte d'Ivoire" -> "cote d ivoire"
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const byId = new Map(PLAYERS.map(p => [p.id, p]));
const nameKey = p => p._n || (p._n = key(p.n));
const searchKey = p => p._s || (p._s = key(p.n + ' ' + p.cl.join(' ')));
const initials = name => {
  const parts = name.replace(/[^\p{L}\s'-]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};
const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const niceDate = s => { const d = new Date(s + 'T00:00:00Z'); return isNaN(d) ? s : dateFmt.format(d); };
// one format for every year range on the page: 2009–2018, or a single year
const yearsOf = (a, b) => (a === b ? String(a) : a + '–' + b);
const flag = code => {
  const f = FLAGS[code];
  if (!f) return '';
  const w = +(/viewBox="0 0 (\d+) 40"/.exec(f) || [0, 60])[1];
  return '<span class="flag" style="width:calc(var(--f,14px) * ' + (w / 40).toFixed(3) + ')" aria-hidden="true">' + f + '</span>';
};
const flagName = p => flag(p.c) + ' ' + esc(p.cn);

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

const STATS = [
  { k: 'm', label: 'Matches', long: 'Matches played', unitLabel: 'matches', get: p => p.m },
  { k: 'g', label: 'Goals', long: 'Goals scored', unitLabel: 'goals', get: p => p.g },
  { k: 'a', label: 'Assists', long: 'Assists made', unitLabel: 'assists', get: p => p.a },
  { k: 'h', label: 'Hat-tricks', long: 'Hat-tricks', unitLabel: 'hat-tricks', get: p => p.h },
  { k: 'ls', label: 'Scoring streak', long: 'Longest scoring streak', unit: 'games', unitLabel: 'games in a row', get: p => p.ls },
  { k: 'bd', label: 'Ballon d\'Or', long: 'Ballons d\'Or', unitLabel: 'awards', get: p => p.bd },
  { k: 'ind', label: 'Individual awards', long: 'Individual awards', unitLabel: 'awards', get: p => (p.it == null ? null : p.it + p.ts) },
  { k: 'tt', label: 'Team trophies', long: 'Team trophies', unitLabel: 'trophies', get: p => p.tt },
  { k: 'cs', label: 'Clean sheets', long: 'Clean sheets', unitLabel: 'clean sheets', get: p => p.cs },
  { k: 'min', label: 'Minutes', long: 'Minutes played', unitLabel: 'minutes', get: p => p.min },
  { k: 'pen', label: 'Penalties', long: 'Penalties scored', unitLabel: 'penalties', get: p => p.pen },
  { k: 'pacc', label: 'Penalty accuracy', long: 'Penalty accuracy (20+ scored)', unitLabel: 'per cent', get: p => (p.pen != null && p.patt && p.pen >= 20 ? 100 * p.pen / p.patt : null) },
  { k: 'mv', label: 'Market value', long: 'Market value', unitLabel: '', get: p => p.mv }
];
const STAT = Object.fromEntries(STATS.map(s => [s.k, s]));
// euros as Transfermarkt shows them: €220m, €1.8m, €100k
const fmtMoney = v => (v == null ? '–' : '€' + (v >= 1e6 ? (v / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'm' : v >= 1e3 ? (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(v)));
const fmtStat = (s, v) => (v == null ? '–' : s.k === 'pacc' ? v.toFixed(1) + '%' : s.k === 'mv' ? fmtMoney(v) : (s.dec ? v.toFixed(s.dec) : nf(v)) + (s.unit ? ' ' + s.unit : ''));
const penAcc = p => (p.pen != null && p.patt ? 100 * p.pen / p.patt : null);

const KEEP_UPPER = new Set(['UEFA', 'FIFA', 'CONMEBOL', 'CONCACAF', 'AFC', 'OFC', 'MLS', 'NASL', 'MVP', 'VDV', 'TM', 'U15', 'U17', 'U19', 'U20', 'U21', 'FA', 'DFL', 'CAF', 'ISL', 'II', 'III', 'DDR', 'UAE', 'GCC', 'US', 'AUF', 'CAFA', 'KNVB', 'UI']);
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
  sort: 'm', player: null, cmp: [null, null]
};
const COUNTRY_NAME = {}, COUNTRY_COUNT = {};
PLAYERS.forEach(p => { COUNTRY_NAME[p.c] = p.cn; COUNTRY_COUNT[p.c] = (COUNTRY_COUNT[p.c] || 0) + 1; });
const COUNTRIES = Object.keys(COUNTRY_NAME).sort((a, b) => COUNTRY_NAME[a].localeCompare(COUNTRY_NAME[b]));
// other names a country is searched by (the code itself is one of them)
const COUNTRY_ALIASES = {
  USA: ['usa', 'us', 'u s a', 'united states of america', 'america'], NED: ['holland'], KOR: ['korea', 'republic of korea'],
  CZE: ['czechia', 'czechoslovakia'], CIV: ['cote d ivoire'], URS: ['ussr', 'soviet'], IRL: ['ireland', 'eire'],
  GER: ['west germany', 'deutschland'], SRB: ['yugoslavia', 'serbia and montenegro'], BIH: ['bosnia']
};
const COUNTRY_KEYS = Object.fromEntries(COUNTRIES.map(c => [c, [...new Set([COUNTRY_NAME[c]].concat(COUNTRY_ALIASES[c] || []).map(key))]]));
const ALL_NAMES = key(PLAYERS.flatMap(p => [p.n].concat(p.cl)).join(' '));      // every player and club, for "is this also a name?"
const countryMatches = q => COUNTRIES.filter(c => COUNTRY_KEYS[c].some(n => n.startsWith(q)) || c.toLowerCase().startsWith(q));
// A typed country name filters to that country. A full name or alias always does; a code or the start of a name
// only when it is not also the start of a player's or a club's name ("por" is Porto, "portu" is Portugal).
function countryQuery(q) {
  if (q.length < 2) return null;
  const named = COUNTRIES.filter(c => COUNTRY_KEYS[c].some(n => n === q));
  if (named.length === 1) return named[0];
  const pre = countryMatches(q);
  return pre.length === 1 && !ALL_NAMES.includes(q) ? pre[0] : null;
}
const activeCountry = () => countryQuery(key(state.q)) || state.country;
const hasData = p => p.tm != null;

function writeHash() {
  const q = new URLSearchParams();
  if (state.tab !== 'players') q.set('tab', state.tab);
  if (state.pos !== 'all') q.set('pos', state.pos);
  if (state.eras.size) q.set('era', [...state.eras].sort().join(','));
  if (state.country !== 'all') q.set('c', state.country);
  if (state.q) q.set('q', state.q);
  if (state.sort !== 'm') q.set('sort', state.sort);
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
  const q = key(state.q), cq = countryQuery(q), country = cq || state.country;
  const list = PLAYERS.filter(p => {
    if (state.pos !== 'all' && p.p !== state.pos) return false;
    if (state.eras.size && !p.e.some(d => state.eras.has(d))) return false;
    if (country !== 'all' && p.c !== country) return false;
    if (q && !cq && !searchKey(p).includes(q)) return false;
    return true;
  });
  const s = STAT[state.sort];
  list.sort((a, b) => {
    const va = s.get(a), vb = s.get(b);
    if (va == null && vb == null) return a.n.localeCompare(b.n);
    if (va == null) return 1;
    if (vb == null) return -1;
    return vb - va || a.n.localeCompare(b.n);
  });
  return list;
}

/* ------------------------------------------------------------------ search suggestions */
let sugActive = -1;
const byRelevance = k => (a, b) => (nameKey(b).startsWith(k) ? 1 : 0) - (nameKey(a).startsWith(k) ? 1 : 0) || b.m - a.m || a.n.localeCompare(b.n);
// the club the query matched, with the years there, to show under the name
function matchedSpell(p, k) {
  for (const x of p.sp) { const c = x[0].replace(/^→\s*/, ''); if (key(c).includes(k)) return c + ' ' + yearsOf(x[1], x[2]); }
  return null;
}
function suggestionItems(text) {
  const k = key(text);
  if (!k) return [];
  const cq = countryQuery(k), out = [];
  if (cq) out.push({ country: cq });
  const players = cq ? PLAYERS.filter(p => p.c === cq) : PLAYERS.filter(p => searchKey(p).includes(k));
  players.sort(byRelevance(k));
  players.forEach(p => out.push({ player: p, spell: cq ? null : matchedSpell(p, k) }));   // everyone who matches: the list scrolls
  // a country the query could also mean (the start of a name that is also a club, say) is offered after the players
  countryMatches(k).filter(c => c !== cq).slice(0, 2).forEach(c => out.push({ country: c }));
  return out;
}
function drawSuggestions() {
  const sug = $('#sug');
  const items = suggestionItems($('#q').value);
  const many = items.filter(it => it.player).length;
  sug.innerHTML = (many > 8 ? '<div class="sug-head">' + many + ' players · scroll for more</div>' : '') + items.map(it => it.country
    ? '<button type="button" role="option" data-country="' + it.country + '">' + flag(it.country) + '<span><b>' + esc(COUNTRY_NAME[it.country]) + '</b><br><small>Country · ' + COUNTRY_COUNT[it.country] + ' players</small></span></button>'
    : '<button type="button" role="option" data-id="' + it.player.id + '"><span class="avatar" style="--c:' + POS[it.player.p].color + '">' + esc(initials(it.player.n)) + '</span><span><b>' + esc(it.player.n) + '</b><br><small>' + flagName(it.player) + ' · ' + POS[it.player.p].one + ' · ' + yearsOf(it.player.y[0], it.player.y[1]) + '</small>' + (it.spell ? '<br><small class="hit">' + esc(it.spell) + '</small>' : '') + '</span></button>').join('');
  sug.hidden = !items.length;
  sugActive = -1;
}
function chooseSuggestion(btn) {
  $('#sug').hidden = true;
  if (btn.dataset.country) { state.country = btn.dataset.country; state.q = ''; changed(); $('#q').focus(); }
  else openPlayer(+btn.dataset.id);
}

/* ------------------------------------------------------------------ players view */
function buildControls() {
  const decades = META.decades;
  $('#facts').innerHTML =
    '<span class="fact"><b>' + PLAYERS.length + '</b> players</span>' +
    '<span class="fact"><b>' + META.countries + '</b> countries</span>' +
    '<span class="fact"><b>' + decades[0] + 's–' + decades[decades.length - 1] + 's</b> · ' + decades.length + ' decades</span>' +
    '<span class="fact"><b>' + STATS.length + '</b> statistics to rank by</span>' +
    '<span class="fact">Built <b>' + esc(META.built) + '</b></span>';
  $('#foot-meta').textContent = PLAYERS.length + ' players · built ' + META.built;

  $('#pos').innerHTML = '<button type="button" data-pos="all">All</button>' + POS_ORDER.map(c =>
    '<button type="button" data-pos="' + c + '" style="--c:' + POS[c].color + '"><span class="dot"></span>' + POS[c].many + '</button>').join('');
  $('#eras').innerHTML = '<span class="lbl">Played in</span><button type="button" class="chip" data-era="all">Any decade</button>' +
    decades.map(d => '<button type="button" class="chip" data-era="' + d + '">' + d + 's</button>').join('');
  $('#country').innerHTML = '<option value="all">All countries</option>' + COUNTRIES.map(c => '<option value="' + c + '">' + esc(COUNTRY_NAME[c]) + ' (' + COUNTRY_COUNT[c] + ')</option>').join('');
  $('#sort').innerHTML = STATS.map(s => '<option value="' + s.k + '">' + esc(s.long) + '</option>').join('');

  $('#pos').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; state.pos = b.dataset.pos; changed(); });
  $('#eras').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.era === 'all') state.eras.clear();
    else { const d = +b.dataset.era; if (state.eras.has(d)) state.eras.delete(d); else state.eras.add(d); }
    changed();
  });
  $('#country').addEventListener('change', e => {
    state.country = e.target.value;
    if (countryQuery(key(state.q))) state.q = '';             // the typed country would win over the list
    changed();
  });
  $('#sort').addEventListener('change', e => { state.sort = e.target.value; changed(); });
  const q = $('#q'), sug = $('#sug');
  q.addEventListener('input', () => { state.q = q.value; changed(); drawSuggestions(); });
  q.addEventListener('focus', () => { if (q.value) drawSuggestions(); });
  q.addEventListener('keydown', e => {
    const its = $$('button', sug);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!its.length) return;
      e.preventDefault();
      sugActive = (sugActive + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length;
      its.forEach((b, i) => b.classList.toggle('active', i === sugActive));
      its[sugActive].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (sug.hidden) drawSuggestions();
      else if (sugActive >= 0 && its[sugActive]) chooseSuggestion(its[sugActive]);
      else if (its.length) chooseSuggestion(its[0]);
    } else if (e.key === 'Escape') sug.hidden = true;
  });
  q.addEventListener('blur', () => setTimeout(() => { sug.hidden = true; }, 160));
  sug.addEventListener('mousedown', e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); chooseSuggestion(b); } });
  $('#qclear').addEventListener('click', () => { q.value = ''; state.q = ''; changed(); q.focus(); });
  const reset = () => { state.pos = 'all'; state.eras.clear(); state.country = 'all'; state.q = ''; changed(); };
  $('#reset').addEventListener('click', reset);
  $('#empty-reset').addEventListener('click', reset);
  $('#podium').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) openPlayer(+b.dataset.id); });
  $('#chart').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) openPlayer(+b.dataset.id); });
  $('#random').addEventListener('click', randomPlayer);
}

function syncControls() {
  $$('#pos button').forEach(b => { const on = b.dataset.pos === state.pos; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $$('#eras button').forEach(b => { const on = b.dataset.era === 'all' ? !state.eras.size : state.eras.has(+b.dataset.era); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#country').value = activeCountry();
  $('#sort').value = state.sort;
  const q = $('#q');
  if (q.value !== state.q) q.value = state.q;
  $('#searchbox').classList.toggle('has', !!state.q);
  $$('.tabs a').forEach(a => { const on = a.dataset.tab === state.tab; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $$('.view').forEach(v => { v.hidden = v.id !== 'view-' + state.tab; });
}

function changed() { $('#sug').hidden = true; syncControls(); renderAll(); writeHash(); }

function renderPlayers() {
  const list = filtered();
  const s = STAT[state.sort];
  $('#count').innerHTML = '<b>' + list.length + '</b> of ' + PLAYERS.length + ' players';

  // the leaders of the chosen statistic under the filters
  const leaders = list.filter(p => s.get(p) > 0).sort((a, b) => s.get(b) - s.get(a) || a.n.localeCompare(b.n));
  const max = leaders.length ? s.get(leaders[0]) : 0;
  const cq = countryQuery(key(state.q));
  // a typed search is a list of people, not a leaderboard: everyone who matches is shown, whatever their value
  const searching = !!key(state.q) && !cq;
  const scope = (state.pos === 'all' ? 'all positions' : POS[state.pos].many.toLowerCase()) +
    (state.eras.size ? ', ' + [...state.eras].sort().join(' + ') : '') +
    (activeCountry() !== 'all' ? ', ' + COUNTRY_NAME[activeCountry()] : '') +
    (state.q && !cq ? ', “' + state.q.trim() + '”' : '');
  $('#podium-title').innerHTML = 'Leaders · ' + esc(s.long) + ' <span>' + esc(scope) + '</span>';
  $('#podium').innerHTML = leaders.slice(0, 3).map((p, i) =>
    '<button type="button" class="pod' + (i === 0 ? ' first' : '') + '" data-id="' + p.id + '">' +
    '<span class="medal m' + (i + 1) + '">' + (i + 1) + '</span>' +
    '<span class="who"><span class="nm">' + esc(p.n) + '</span><span class="sub">' + flagName(p) + ' · ' + POS[p.p].one + ' · ' + p.y[0] + '–' + p.y[1] + '</span></span>' +
    '<span><span class="val">' + fmtStat(s, s.get(p)) + '</span><span class="unit">' + (s.unitLabel || '') + '</span></span>' +
    '</button>').join('');

  $('#chart-sub').textContent = s.long.toLowerCase() + (list.length < PLAYERS.length ? ' · ' + list.length + ' players match the filters' : '');
  $('#chart-title').textContent = searching ? 'All ' + list.length : 'Top 25';
  let rank = 0, prev = null;
  $('#chart').innerHTML = (searching ? list : leaders.slice(0, 25)).map((p, i) => {
    const v = s.get(p), shown = fmtStat(s, v);
    if (shown !== prev) rank = i + 1;                          // equal values share a rank (as shown: two 97.7% are one rank)
    prev = shown;
    return '<button type="button" class="bar-row" data-id="' + p.id + '"><span class="rk">' + rank + '</span>' +
      '<span class="nm">' + flag(p.c) + ' ' + esc(p.n) + ' <span class="pos" style="--c:' + POS[p.p].color + '" title="' + POS[p.p].one + '">' + p.p + '</span></span>' +
      '<span class="track"><i style="width:' + (v > 0 && max ? Math.max(1, 100 * v / max) : 0).toFixed(1) + '%"></i></span><span class="v">' + shown + '</span></button>';
  }).join('');
  const none = list.length === 0, noValues = !none && !searching && leaders.length === 0;
  $('#empty').hidden = !(none || noValues);
  $('#leaders').hidden = none || noValues;
  $('#empty-title').textContent = none ? 'No player matches these filters.' : 'No player has a value for this statistic.';
  $('#empty-hint').textContent = none ? 'Try another decade, another position, or clear the search.' : 'Players with a value of zero are left out of the ranking. Choose another statistic or widen the filters.';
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
const posTag = p => '<span class="pos" style="--c:' + POS[p.p].color + '" title="' + POS[p.p].one + '">' + p.p + '</span>';

// the club the player is at now: a spell that runs to the latest year in the data, the one that started last
// (the list puts a parent club before its loans, so the last row is not always the current club)
const NOW_YEAR = Math.max(...PLAYERS.flatMap(p => p.sp.map(x => x[2])));
function currentSpell(p) {
  let best = -1;
  p.sp.forEach((x, i) => { if (x[2] === NOW_YEAR && (best < 0 || x[1] >= p.sp[best][1])) best = i; });
  return best;
}
const nowClub = p => { const i = currentSpell(p); return i < 0 ? null : p.sp[i][0].replace(/^→\s*/, ''); };

// the clubs and the national team, with the years each was played
function careerHtml(p) {
  const y0 = p.y[0], y1 = p.y[1];
  const now = currentSpell(p);
  const items = p.sp.map((x, i) => ({ name: x[0].replace(/^→\s*/, ''), from: Math.max(y0, x[1]), to: Math.min(y1, Math.max(x[1], x[2])), loan: /^→/.test(x[0]), nat: false, now: i === now }));
  if (p.ns) items.push({ name: p.cn, from: Math.max(y0, p.ns[1]), to: Math.min(y1, Math.max(p.ns[1], p.ns[2])), nat: true });
  const years = it => yearsOf(it.from, it.to);
  return '<h3>Career <span class="h3sub">· clubs and country, with the years played</span></h3>' +
    '<div class="legend sp">' + items.map(it => '<span class="' + (it.nat ? 'nat' : it.loan ? 'loan' : '') + (it.now ? ' now' : '') + '"><i></i><b>' + esc(it.name) + '</b> ' + years(it) + (it.loan ? ' (loan)' : '') + (it.now ? ' <em>now</em>' : '') + '</span>').join('') + '</div>' +
    '<div class="tags">' + p.e.map(d => '<span class="tag dec">' + d + 's</span>').join('') + '</div>';
}

// A card opened with "Random player" shows a single Random button, which goes to another random player.
// Any other way of opening a card (a row, a suggestion, a link) goes back to Previous and Next through the list.
let navRandom = false;
const recent = [];
function randomPlayer() {
  const pool = PLAYERS.filter(p => !recent.includes(p.id) && p.id !== state.player);   // any player at all, whatever the filters say
  const pick = pool[Math.floor(Math.random() * pool.length)];
  recent.push(pick.id); if (recent.length > 40) recent.shift();
  navRandom = true;
  openPlayer(pick.id, false, true);
}

function openPlayer(id, fromHash, keepNav) {
  const p = byId.get(id);
  if (!p) return;
  if (!keepNav) navRandom = false;
  const wasOpen = state.player != null;
  state.player = id;
  $('#sug').hidden = true;
  const c = POS[p.p].color;
  $('#m-avatar').textContent = initials(p.n);
  $('#m-avatar').style.setProperty('--c', c);
  $('#m-name').textContent = p.n;
  $('#m-meta').innerHTML = '<span class="who">' + flagName(p) + '</span><span class="pos" style="--c:' + c + '">' + POS[p.p].one + '</span><span>' + p.y[0] + '–' + p.y[1] + '</span>' + (p.b ? '<span>born ' + p.b + '</span>' : '') + (nowClub(p) ? '<span class="nowclub">Now at <b>' + esc(nowClub(p)) + '</b></span>' : '');
  $('#m-wiki').href = 'https://en.wikipedia.org/wiki/' + encodeURIComponent(p.w.replace(/ /g, '_'));
  // a few players have no Transfermarkt profile: the link is left out
  const tmLink = $('#m-tm');
  tmLink.hidden = !p.t;
  if (p.t) tmLink.href = 'https://www.transfermarkt.com/-/profil/spieler/' + encodeURIComponent(p.t);

  const s = STAT[state.sort];
  const tiles = [];
  tiles.push(tile('Matches', nf(p.m), p.cm > 0 ? nf(p.cm) + ' club + ' + nf(p.im) + ' country' : 'the national team', s.k === 'm'));
  tiles.push(tile('Goals', nf(p.g), p.cm > 0 ? nf(p.cg) + ' club + ' + nf(p.ig) + ' country' : 'the national team', s.k === 'g'));
  if (p.a != null) tiles.push(tile('Assists', nf(p.a), '', s.k === 'a'));
  if (p.h != null) tiles.push(tile('Hat-tricks', nf(p.h), '3+ goals in a match', s.k === 'h'));
  if (p.ls != null) tiles.push(tile('Scoring streak', p.ls + ' <small>games</small>', p.lsd ? p.lsd[2] + ' goals, ' + niceDate(p.lsd[0]) + '–' + niceDate(p.lsd[1]) : '', s.k === 'ls'));
  if (p.bd != null) tiles.push(tile('Ballon d\'Or', nf(p.bd), p.bd === 1 ? 'award' : 'awards', s.k === 'bd'));
  if (p.it != null) tiles.push(tile('Individual awards', nf(p.it + p.ts), p.ts ? p.it + ' awards + ' + p.ts + ' top-scorer' : (p.it === 1 ? 'award' : 'awards'), s.k === 'ind'));
  if (p.tt != null) tiles.push(tile('Team trophies', nf(p.tt), 'senior titles', s.k === 'tt'));
  if (p.cs != null) tiles.push(tile('Clean sheets', nf(p.cs), '60+ minutes, no goal conceded', s.k === 'cs'));
  if (p.pen != null) tiles.push(tile('Penalties', nf(p.pen), p.patt ? 'of ' + nf(p.patt) + ' · ' + penAcc(p).toFixed(1) + '% scored' : 'scored', s.k === 'pen' || s.k === 'pacc'));
  if (p.min != null) tiles.push(tile('Minutes', nf(p.min), 'about ' + nf(Math.round(p.min / 90)) + ' full matches', s.k === 'min'));
  if (p.mv != null) tiles.push(tile('Market value', fmtMoney(p.mv), p.mvd ? 'Transfermarkt, ' + niceDate(p.mvd) : 'Transfermarkt', s.k === 'mv'));

  let notes = '';
  const cover = hasData(p) && p.m ? Math.round(100 * p.tm / p.m) : 0;
  if (!hasData(p)) notes += '<div class="note info">No match list was available for this player, so assists, hat-tricks and the other match-list statistics are empty.</div>';
  else {
    if (p.sc === 'nt') notes += '<div class="note">The article gives no club appearances for this player, so the figures are the national team alone.</div>';
    else if (p.sc !== 'all' && p.sc !== 'tm') notes += '<div class="note">Matches and goals are the infobox totals of the article (league matches, sometimes with state leagues) plus the national team. No complete all-competitions career table was found, so cup and continental matches may be missing.</div>';
    if (p.tm < 0.6 * p.m) notes += '<div class="note">The match list behind assists, hat-tricks, the scoring streak, penalties and minutes holds about ' + cover + '% of the career matches, so those figures are a floor, not a career total.</div>';
    else notes += '<div class="note info">Assists, hat-tricks, the scoring streak, penalties and minutes are counted in the player\'s Transfermarkt match list, which ' + (cover >= 98 ? 'covers the whole career.' : 'holds about ' + cover + '% of the career matches.');
  }

  let posHtml = '';
  if (p.pp && p.pp.length) {
    posHtml = '<h3>Positions <span class="h3sub">· share of the ' + nf(p.pq || 0) + ' matches that list a position</span></h3><div class="posbar">' + p.pp.map(x => { const l = LINE[x[0]] || ['M', x[0]]; return '<i style="width:' + Math.max(1, x[1]) + '%;background:' + POS[l[0]].color + '" title="' + esc(l[1]) + ' ' + x[1] + '%"></i>'; }).join('') + '</div>' +
      '<div class="legend">' + p.pp.map(x => { const l = LINE[x[0]] || ['M', x[0]]; return '<span><b style="color:' + POS[l[0]].color + '">●</b> ' + esc(l[1]) + ' <b>' + x[1] + '%</b></span>'; }).join('') + '</div>';
  }

  let timeHtml = '';
  if (p.yr && p.yr.length > 1) {
    const maxM = Math.max(...p.yr.map(y => y[1])) || 1;
    timeHtml = '<h3>' + (p.yrk === 'club' ? 'Club matches and goals by season' : 'Matches and goals by year') +
      ' <span class="h3sub">· the bar is matches, the bright foot is goals' + (p.yrk === 'club' ? '; the national team (' + nf(p.im) + ' matches) is not shown by year' : '') + '</span></h3>' +
      '<div class="timeline">' + p.yr.map(y => '<div class="col" title="' + y[0] + ': ' + nf(y[1]) + ' matches, ' + nf(y[2]) + ' goals"><i class="m" style="height:' + (100 * y[1] / maxM).toFixed(1) + '%">' + (y[2] ? '<b class="g" style="height:' + (y[1] ? Math.min(100, 100 * y[2] / y[1]) : 0).toFixed(1) + '%"></b>' : '') + '</i></div>').join('') + '</div>' +
      '<div class="axis"><span>' + p.yr[0][0] + '</span><span>' + p.yr[p.yr.length - 1][0] + '</span></div>';
  }

  let trophyHtml = '';
  if (p.tr && p.tr.length) {
    const groups = [['bd', 'Ballon d\'Or'], ['ind', 'Individual awards'], ['ts', 'Top-scorer awards'], ['team', 'Team trophies']];
    trophyHtml = '<h3>Trophy cabinet <span class="h3sub">· click a title for the years it was won</span></h3>' + groups.map(g => {
      const items = p.tr.filter(t => t[2] === g[0]);
      if (!items.length) return '';
      const total = items.reduce((a, t) => a + t[1], 0);
      return '<div class="legend" style="margin:10px 0 6px"><span><b>' + g[1] + '</b> · ' + total + '</span></div><div class="trophies">' +
        items.slice().sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(t => {
          const head = '<b>' + t[1] + '×</b><span>' + esc(pretty(t[0])) + '</span>';
          if (!t[3] || !t[3].length) return '<div class="trow"><div class="trophy">' + head + '</div></div>';
          return '<div class="trow"><button type="button" class="trophy" aria-expanded="false">' + head + '<i class="chev">▾</i></button><div class="tyears" hidden>' +
            t[3].map(y => '<span>' + esc(y[0]) + (y[1] ? ' <small>' + esc(y[1]) + '</small>' : '') + '</span>').join('') + '</div></div>';
        }).join('') + '</div>';
    }).join('');
  } else if (hasData(p)) trophyHtml = '<h3>Trophy cabinet</h3><p class="count">No senior titles are listed for this player.</p>';

  $('#m-body').innerHTML = '<div class="tiles">' + tiles.join('') + '</div>' + notes + careerHtml(p) + posHtml + timeHtml + trophyHtml;
  $('#modal').hidden = false;
  $('#sheet').scrollTop = 0;
  document.body.style.overflow = 'hidden';
  if (!fromHash) writeHash();
  updateNav();
  if (!wasOpen) $('#m-close').focus();
}

function updateNav() {
  const prev = $('#m-prev'), next = $('#m-next');
  if (navRandom) {                                              // one button is enough: it goes to another random player
    prev.hidden = true; next.hidden = false;
    prev.disabled = next.disabled = false;
    next.textContent = 'Random →';
    next.title = 'Another random player';
    prev.onclick = null; next.onclick = randomPlayer;
    return;
  }
  prev.hidden = next.hidden = false;
  prev.textContent = '← Previous'; next.textContent = 'Next →';
  prev.title = next.title = '';
  const list = filtered();
  let i = list.findIndex(p => p.id === state.player);
  let pool = list;
  if (i < 0) { pool = PLAYERS; i = pool.findIndex(p => p.id === state.player); }
  prev.disabled = i <= 0;
  next.disabled = i < 0 || i >= pool.length - 1;
  prev.onclick = () => { if (i > 0) openPlayer(pool[i - 1].id); };
  next.onclick = () => { if (i >= 0 && i < pool.length - 1) openPlayer(pool[i + 1].id); };
}

function closePlayer(fromHash) {
  if (state.player == null) return;
  const id = state.player;
  state.player = null;
  $('#modal').hidden = true;
  document.body.style.overflow = '';
  if (!fromHash) { writeHash(); const b = $('#chart [data-id="' + id + '"]'); if (b && state.tab === 'players') b.focus({ preventScroll: true }); }
}

function setupModal() {
  $('#m-close').addEventListener('click', () => closePlayer());
  $('#modal').addEventListener('mousedown', e => { if (e.target === $('#modal')) closePlayer(); });
  $('#m-body').addEventListener('click', e => {
    const b = e.target.closest('button.trophy');
    if (!b) return;
    const panel = b.nextElementSibling;
    panel.hidden = !panel.hidden;
    b.setAttribute('aria-expanded', String(!panel.hidden));
  });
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
// the comparison colours: green for the player who leads the pair, red for the one behind — the same two colours
// on every row, in the radar, the header and the bars, whatever the two players' positions are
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
    gk ? { label: 'Clean sheets', va: a.cs || 0, vb: b.cs || 0 } : { label: 'Penalties scored', va: a.pen || 0, vb: b.pen || 0 }
  ];
  const W = 520, H = 396, cx = 260, cy = 178, R = 112, n = axes.length;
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
  const side = (p, cls, color) => '<div class="cmp-side ' + cls + '"><span class="avatar lg" style="--c:' + color + '">' + esc(initials(p.n)) + '</span><div><h3 style="color:' + color + '"><button type="button" class="linkish name" data-id="' + p.id + '">' + esc(p.n) + '</button></h3>' +
    '<div class="sub">' + flagName(p) + ' · ' + POS[p.p].one + ' · ' + p.y[0] + '–' + p.y[1] + '</div></div></div>';
  const names = '<div class="cmp-names"><span style="color:' + CMP_A + '">' + esc(a.n) + '</span><span class="mid">vs</span><span style="color:' + CMP_B + '">' + esc(b.n) + '</span></div>';
  const verdict = wa === wb
    ? 'Evenly matched: each leads in <b>' + wa + '</b> statistics.'
    : '<b>' + wa + ' – ' + wb + '</b> · ' + esc(wa > wb ? a.n : b.n) + ' leads in ' + Math.max(wa, wb) + ' of ' + (wa + wb) + ' statistics.';
  $('#cmp').innerHTML =
    '<div class="card"><div class="cmp-head">' + side(a, 'a', CMP_A) + '<div class="vs">vs</div>' + side(b, 'b', CMP_B) + '</div>' +
    '<div class="verdict">' + verdict + '</div>' + radar(a, b) + names +
    '<div class="cmp-grid">' + rows.map(r => {
      const max = Math.max(r.va || 0, r.vb || 0) || 1;
      const ca = r.va == null ? '' : (r.vb == null || r.va > r.vb ? ' win wa' : (r.va < r.vb ? ' lose' : ''));
      const cb = r.vb == null ? '' : (r.va == null || r.vb > r.va ? ' win wb' : (r.vb < r.va ? ' lose' : ''));
      return '<div class="rowline"><div class="val a' + ca + '">' + fmtStat(r.s, r.va) + '</div><div class="mid">' + esc(r.s.long) + '</div><div class="val' + cb + '">' + fmtStat(r.s, r.vb) + '</div></div>' +
        '<div class="rowline"><div class="bar a"><i style="width:' + (r.va == null ? 0 : 100 * r.va / max).toFixed(1) + '%;background:' + CMP_A + '"></i></div><div></div><div class="bar"><i style="width:' + (r.vb == null ? 0 : 100 * r.vb / max).toFixed(1) + '%;background:' + CMP_B + '"></i></div></div>';
    }).join('') + '</div>' +
    '<p class="count" style="margin:14px 0 0">Each row is scaled to the larger of the two values. “–” means the source has no value. Match-list statistics are a floor for players whose list is incomplete (the player card says how complete it is).</p></div>';
}

function setupCompare() {
  const setup = (inputId, sugId, slot) => {
    const input = $('#' + inputId), sug = $('#' + sugId);
    let active = -1;
    const items = () => $$('button', sug);
    const draw = () => {
      const q = key(input.value);
      const cur = byId.get(state.cmp[slot]);
      const list = (q ? PLAYERS.filter(p => searchKey(p).includes(q)).sort(byRelevance(q)) : PLAYERS.slice().sort((x, y) => y.m - x.m).slice(0, 8))
        .filter(p => !cur || p.id !== cur.id || q);
      active = -1;
      const tone = slot === 0 ? CMP_A : CMP_B;
      sug.innerHTML = list.map(p => '<button type="button" role="option" data-id="' + p.id + '"><span class="avatar" style="--c:' + tone + '">' + esc(initials(p.n)) + '</span><span><b>' + esc(p.n) + '</b><br><small>' + flagName(p) + ' · ' + POS[p.p].one + ' · ' + p.y[0] + '–' + p.y[1] + '</small></span></button>').join('');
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
  const copyText = text => {
    // the older way first: it runs inside the click itself, which every browser accepts
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    if (ok) return Promise.resolve(true);
    if (!navigator.clipboard || !navigator.clipboard.writeText) return Promise.resolve(false);
    return Promise.race([navigator.clipboard.writeText(text).then(() => true, () => false), new Promise(resolve => setTimeout(() => resolve(false), 1500))]);
  };
  $('#copycmp').addEventListener('click', () => {
    const msg = $('#copy-msg'), text = location.href;
    copyText(text).then(ok => {
      if (ok) { msg.textContent = 'Link copied'; setTimeout(() => { if (msg.textContent === 'Link copied') msg.textContent = ''; }, 2000); return; }
      // the browser refused: show the link, selected, so that it can be copied by hand
      msg.innerHTML = 'Copy the link: <input id="copy-link" readonly value="' + esc(text) + '" aria-label="Link to this comparison">';
      const input = $('#copy-link'); input.focus(); input.select();
    });
  });
  $('#cmp').addEventListener('click', e => { const b = e.target.closest('button.name'); if (b) openPlayer(+b.dataset.id); });
}

/* ------------------------------------------------------------------ quiz */
const quiz = { score: 0, streak: 0, best: 0, done: 0, q: null };   // done: questions finished, so 0 / 0 at the start
const QUIZ_MAX = 3;                 // points for a right answer with only the first three clues
const pick = a => a[Math.floor(Math.random() * a.length)];

// trophy names that read well in a sentence; the others get a tidy version of the source name
const TROPHY_NAMES = {
  'UEFA CHAMPIONS LEAGUE WINNER': 'Champions League', 'UEFA SUPERCUP WINNER': 'UEFA Super Cup', 'WORLD CUP WINNER': 'World Cup',
  'ENGLISH FA CUP WINNER': 'FA Cup', 'FIFA CLUB WORLD CUP WINNER': 'Club World Cup', 'ITALIAN CHAMPION': 'Serie A', 'ENGLISH CHAMPION': 'Premier League',
  'ENGLISH SUPER CUP WINNER': 'Community Shield', 'SPANISH CHAMPION': 'La Liga', 'SPANISH CUP WINNER': 'Copa del Rey', 'ENGLISH LEAGUE CUP WINNER': 'League Cup',
  'ITALIAN CUP WINNER': 'Coppa Italia', 'EUROPEAN CHAMPION': 'European Championship', 'GERMAN CUP WINNER': 'DFB-Pokal', 'GERMAN CHAMPION': 'Bundesliga',
  'UEFA CUP WINNER': 'UEFA Cup', 'FRENCH CHAMPION': 'Ligue 1', 'EUROPA LEAGUE WINNER': 'Europa League', 'COPA AMÉRICA WINNER': 'Copa América',
  'DUTCH CHAMPION': 'Eredivisie', 'FRENCH CUP WINNER': 'Coupe de France', 'PORTUGUESE CHAMPION': 'Primeira Liga', 'AFRICA CUP WINNER': 'Africa Cup of Nations',
  'EUROPEAN CHAMPION CLUBS\' CUP WINNER': 'European Cup', 'EUROPAPOKAL DER POKALSIEGER SIEGER': 'European Cup Winners\' Cup',
  'ASIAN CUP WINNER': 'Asian Cup', 'GOLD CUP WINNER': 'Gold Cup', 'WINNER BALLON D\'OR': 'Ballon d\'Or', 'GOLDEN BOOT WINNER (EUROPE)': 'European Golden Boot',
  'CAMPEÃO CARIOCA': 'Carioca Championship', 'CAMPEÃO PAULISTA': 'Paulista Championship', 'CAMPEÃO GAÚCHO': 'Gaúcho Championship', 'CAMPEÃO MINEIRO': 'Mineiro Championship',
  'CAMPEÓN LIGA PROFESIONAL': 'Liga Profesional', 'CAMPEÓN SUPERCOPA ARGENTINA': 'Supercopa Argentina', 'CAMPEÓN TROFEO DE CAMPEONES': 'Trofeo de Campeones',
  'CAMPEÓN COPA ECUADOR': 'Copa Ecuador', 'CAMPEÓN SUPERCOPA ECUADOR': 'Supercopa Ecuador', 'MEXICAN CAMPEÓN DE CAMPEONES': 'Campeón de Campeones'
};
// youth, lower-tier and regional titles make poor clues
const TROPHY_SKIP = /UNDER|PRIMAVERA|VIAREGGIO|THIRD TIER|DRITTLIGA|SÉRIE B|SUPERETTAN|SERIE C|REGIONALLIGA|SAXONY|MIDDLE RHINE|BADEN|BAVARIAN|SAARLAND|WESTERN GERMAN|NEWCOMER|NORDESTE|TAÇA RIO|GÁUCHA/;
// competitions that end in the second year of the season, so "2015/16" is remembered as 2016
const DECIDED_IN_SECOND_YEAR = /^(Champions League|Europa League|UEFA Cup|European Cup|European Cup Winners' Cup|UEFA Super Cup|World Cup|UEFA Euro|Copa América|FIFA Club World Cup|Gold Cup|Africa Cup of Nations|UEFA Nations League.*|Copa Libertadores|Copa Sudamericana|CONCACAF Champions League|AFC Champions League.*)$/;
const NO_ARTICLE = /^(Serie A|La Liga|LaLiga|Bundesliga|Ligue 1|Eredivisie|Premier League|Primeira Liga|MLS Cup|Major League Soccer)$/;
const TOP_SCORER_COMP = new Set(['LaLiga', 'UEFA Champions League', 'Serie A', 'Premier League', 'Bundesliga', 'World Cup', 'FIFA Club World Cup', 'Ligue 1',
  'UEFA Euro', 'DFB-Pokal', 'Copa del Rey', 'Eredivisie', 'Copa América', 'Africa Cup of Nations', 'UEFA Europa League', 'FA Cup', 'Coupe de France',
  'Major League Soccer', 'Copa Libertadores', 'Liga Portugal', 'Saudi Pro League', 'Süper Lig', 'Scottish Premiership', 'Jupiler Pro League', 'Russian Cup',
  'Ukrainian Cup', 'Ekstraklasa', 'Egyptian Premier League', 'Qatar Stars League', 'UAE Pro League', 'J1 League', 'Liga MX Clausura', 'UEFA Nations League A',
  'UEFA Nations League Finals', 'Gold Cup', 'Copa do Brasil', 'EFL Cup', 'League Cup', 'Coupe de la Ligue', 'King\'s Cup', 'Taça de Portugal', 'KNVB Beker',
  'Copa Sudamericana', 'Primeira Divisão', 'Nemzeti Bajnokság', 'SuperLiga', 'Premier Liga', 'Persian Gulf Pro League', 'Hrvatski nogometni kup', 'Egypt Cup',
  'AFC Champions League Two', 'CONCACAF Champions League']);
const POS_PHRASE = {
  SW: 'as a sweeper', CB: 'at centre-back', LB: 'at left-back', RB: 'at right-back', DM: 'in defensive midfield', CM: 'in central midfield',
  RM: 'in right midfield', LM: 'in left midfield', AM: 'in attacking midfield', LW: 'on the left wing', RW: 'on the right wing',
  SS: 'as a second striker', CF: 'as a centre-forward'
};

function decidedYear(name, season) {
  const m = /^(\d{4})\/(\d{2})$/.exec(season);
  return m && DECIDED_IN_SECOND_YEAR.test(name) ? String(+m[1] + 1) : season;
}
function trophyName(raw) {
  if (TROPHY_NAMES[raw]) return TROPHY_NAMES[raw];
  const league = / CHAMPION$/.test(raw);                 // "BELGIAN CHAMPION" is the league title
  const s = raw.replace(/^WINNER /, '').replace(/ WINNER\b/g, '').replace(/\bCHAMPION\b/g, '').replace(/\s+/g, ' ').replace(/[-–\s]+$/, '').trim();
  const name = pretty(s);
  return league && !/LEAGUE|CUP|LIGA|SERIE|BOWL|MLS|NASL|SEASON|CHAMPIONSHIP|CLAUSURA|APERTURA|VERANO|INVIERNO|CAMPEÃO|CAMPEÓN|RECOPA|SUPERCOPA|COPA|TROFEO/.test(s) ? name + ' league' : name;
}

// one trophy and the year it was won, or one top-scorer award
function honourClue(p) {
  const trophies = [], scorers = [];
  (p.tr || []).forEach(t => {
    (t[3] || []).forEach(r => {
      if (t[2] === 'ts') {
        const m = /^(.*?)\s+-\s+(\d+)\s+Goals?$/.exec(r[1] || '');
        if (m && TOP_SCORER_COMP.has(m[1])) scorers.push({ comp: m[1], goals: +m[2], year: decidedYear(m[1], String(r[0])) });
      } else if (!TROPHY_SKIP.test(t[0])) {
        const name = trophyName(t[0]);
        trophies.push({ name: name, kind: t[2], year: decidedYear(name, String(r[0])), where: r[1] || '' });
      }
    });
  });
  if (scorers.length && (!trophies.length || Math.random() < 0.35)) {
    const x = pick(scorers);
    return 'Top scorer of ' + (NO_ARTICLE.test(x.comp) ? '' : 'the ') + '<b>' + esc(x.comp) + '</b> in <b>' + esc(x.year) + '</b> with <b>' + x.goals + '</b> goals.';
  }
  if (!trophies.length) return null;
  const x = pick(trophies);
  const named = x.kind === 'ind' && /PLAYER|FOOTBALLER|MVP|BOY/i.test(x.name);
  if (!named) return 'Won ' + (NO_ARTICLE.test(x.name) ? '' : 'the ') + '<b>' + esc(x.name) + '</b> in <b>' + esc(x.year) + '</b>.';
  // a footballer-of-the-year award often belongs to a country (Norway's, Croatia's): name the country, so the clue
  // does not promise a club's or a league's award
  const country = awardCountry(x.where);
  return 'Was named' + (country ? " <b>" + esc(country) + "'s " + esc(x.name) + '</b>' : ' <b>' + esc(x.name) + '</b>') + ' in <b>' + esc(x.year) + '</b>.';
}

// the country an award belongs to, when the award's row names one (the place is a country, not a club or a competition);
// Transfermarkt writes the country as its own name (Norway, Croatia) or in FIFA style (Korea Republic)
const TM_COUNTRY_NAMES = { 'Korea Republic': 'South Korea', 'Korea DPR': 'North Korea', 'IR Iran': 'Iran', 'Congo DR': 'DR Congo',
  'USA': 'United States', 'Czechia': 'Czech Republic', 'Côte d\'Ivoire': 'Ivory Coast' };
const COUNTRY_WORDS = new Set([...PLAYERS.map(p => p.cn), ...PLAYERS.map(p => (p.ns || [])[0] || '').flatMap(s => String(s).split('/')), ...Object.keys(TM_COUNTRY_NAMES)].filter(Boolean));
function awardCountry(place) {
  const name = String(place || '').replace(/\s+[-–].*$/, '').trim();
  if (!name) return null;
  if (TM_COUNTRY_NAMES[name]) return TM_COUNTRY_NAMES[name];
  return COUNTRY_WORDS.has(name) ? name : null;
}

// one club and the years there, never the whole list
function clubClue(p) {
  const spells = [];
  p.sp.forEach(x => { const c = x[0].replace(/^→\s*/, ''); if (!/ [BC]$/.test(c) && !spells.some(y => y[0] === c)) spells.push([c, x[1], x[2]]); });
  if (!spells.length) return null;
  const x = pick(spells);
  return 'Played for <b>' + esc(x[0]) + '</b> ' + (x[1] === x[2] ? 'in <b>' + x[1] + '</b>' : '<b>' + yearsOf(x[1], x[2]) + '</b>') + '.';
}
function clubCountClue(p) {
  const clubs = new Set(p.sp.map(x => x[0].replace(/^→\s*/, '')).filter(c => !/ [BC]$/.test(c)));
  return 'Played for <b>' + clubs.size + '</b> different clubs.';
}
function yearClue(p) {
  if (!p.yr || p.yr.length < 3) return null;
  const x = pick(p.yr.slice().sort((a, b) => b[2] - a[2] || b[1] - a[1]).slice(0, 3));
  return 'In <b>' + x[0] + '</b>: <b>' + nf(x[1]) + '</b> ' + (p.yrk === 'club' ? 'club matches' : 'matches') + ' and <b>' + nf(x[2]) + '</b> goals.';
}
function posClue(p) {
  const x = p.pp && p.pp[0];
  if (!x || !POS_PHRASE[x[0]]) return null;
  return 'Most often played ' + POS_PHRASE[x[0]] + ' (<b>' + x[1] + '%</b> of matches).';
}
function nationalClue(p) {
  if (p.im == null) return null;
  return 'Won <b>' + nf(p.im) + '</b> caps and scored <b>' + nf(p.ig) + '</b> international goals.';
}
function statsClue(p) {
  const bits = [];
  if (p.h) bits.push('<b>' + p.h + '</b> hat-tricks');
  if (p.ls) bits.push('a scoring streak of <b>' + p.ls + '</b> games');
  if (p.pen != null && p.patt) bits.push('<b>' + p.pen + '</b> penalties of <b>' + p.patt + '</b>');
  return bits.length ? bits.join(', ') + '.' : 'No other statistics to add.';
}
function tallyClue(p) {
  const bits = [];
  if (p.bd) bits.push('<b>' + p.bd + '×</b> Ballon d\'Or');
  if (p.tt) bits.push('<b>' + p.tt + '</b> team trophies');
  if (p.it) bits.push('<b>' + p.it + '</b> individual awards');
  if (p.p === 'G' && p.cs != null) bits.push('<b>' + nf(p.cs) + '</b> clean sheets');
  return bits.length ? bits.join(', ') + '.' : 'No senior titles on the list.';
}
function totalsClue(p) {
  return '<b>' + nf(p.m) + '</b> matches and <b>' + nf(p.g) + '</b> goals' + (p.a != null ? ', <b>' + nf(p.a) + '</b> assists' : '') + '.';
}

// Five clues a question. The country is never a clue: it would give the answer away. The position and the era
// always come first, then one club with its years and one honour with its year, in either order. The last two
// are drawn from seven kinds and shuffled, so no two questions read the same.
function quizClues(p) {
  const one = POS[p.p].one.toLowerCase();
  const era = (/^[aeiou]/.test(one) ? 'An' : 'A') + ' <b>' + one + '</b> who played <b>' + p.y[0] + '–' + p.y[1] + '</b>.';
  const head = shuffle([clubClue(p), honourClue(p)].filter(Boolean));
  const rest = shuffle([clubCountClue(p), yearClue(p), posClue(p), nationalClue(p), statsClue(p), tallyClue(p), totalsClue(p)].filter(Boolean));
  return [era].concat(head, rest.slice(0, 4 - head.length));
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
    quiz.score += q.points; quiz.streak++; quiz.best = Math.max(quiz.best, quiz.streak); quiz.done++;
  } else {
    q.tried.push(i);
    if (q.shown < q.clues.length) q.shown++;
    else { q.over = true; quiz.streak = 0; quiz.done++; }
  }
  renderQuiz();
}

function renderQuiz() {
  $('#quiz-score').textContent = quiz.score;
  $('#quiz-max').textContent = QUIZ_MAX * quiz.done;
  $('#quiz-n').textContent = quiz.done;
  $('#quiz-streak').textContent = quiz.streak;
  $('#quiz-best').textContent = quiz.best;
  if (!quiz.q) return quizNew();
  const q = quiz.q;
  $('#quiz-clues').innerHTML = q.clues.slice(0, q.shown).map(c => '<li>' + c + '</li>').join('');
  $('#quiz-answers').innerHTML = q.options.map((o, i) =>
    '<button type="button" class="btn answer' + (q.tried.includes(i) ? ' wrong' : '') + (q.over && o.id === q.p.id ? ' right' : '') + '" data-i="' + i + '"' + (q.over || q.tried.includes(i) ? ' disabled' : '') + '><kbd>' + (i + 1) + '</kbd> ' + esc(o.n) + '</button>').join('');
  let res = '', next = '';
  if (q.over) {
    const p = q.p;
    const head = q.points ? '<span class="ok">Correct</span> — <b>' + esc(p.n) + '</b>, +' + q.points + (q.points === 1 ? ' point' : ' points') : '<span class="bad">Not this time</span> — it was <b>' + esc(p.n) + '</b>';
    res = head + ' · ' + nf(p.m) + ' matches, ' + nf(p.g) + ' goals' + (p.bd ? ', ' + p.bd + '× Ballon d\'Or' : '') + ' · ' + flagName(p) + ', ' + p.y[0] + '–' + p.y[1];
    next = '<button type="button" class="btn primary" id="quiz-next">Next question <kbd>Enter</kbd></button>';
  } else if (q.tried.length) res = 'Not quite — one more clue.';
  $('#quiz-result').innerHTML = (res ? '<div class="res">' + res + '</div>' : '') + next;
}

function setupQuiz() {
  $('#quiz-answers').addEventListener('click', e => { const b = e.target.closest('button.answer'); if (b) quizAnswer(+b.dataset.i); });
  $('#quiz-result').addEventListener('click', e => { if (e.target.closest('#quiz-next')) quizNew(); });
  $('#quiz-skip').addEventListener('click', () => { if (quiz.q && !quiz.q.over) { quiz.q.over = true; quiz.q.points = 0; quiz.streak = 0; quiz.done++; renderQuiz(); } });
  $('#quiz-reset').addEventListener('click', () => { quiz.score = 0; quiz.streak = 0; quiz.done = 0; quizNew(); });
}

/* ------------------------------------------------------------------ about */
function renderAbout() {
  const natOnly = PLAYERS.filter(p => p.sc === 'nt');
  const leagueOnly = PLAYERS.filter(p => p.sc !== 'all' && p.sc !== 'tm' && p.sc !== 'nt');
  const withData = PLAYERS.filter(hasData);
  const noData = PLAYERS.filter(p => !hasData(p));
  const someNames = (list, k) => list.slice(0, k).map(p => esc(p.n)).join(', ') + (list.length > k ? ' and ' + (list.length - k) + ' more' : '');
  const thin = withData.filter(p => p.tm < 0.6 * p.m).sort((a, b) => a.tm / a.m - b.tm / b.m);
  const pct = p => Math.round(100 * p.tm / p.m) + '%';
  const tl = META.timelines || { all: 0, club: 0 };
  $('#coverage').innerHTML =
    '<li><b>Matches and goals</b> come from Wikipedia: the career-statistics table (every senior club competition) plus the senior national team from the infobox. For <b>' + (PLAYERS.length - leagueOnly.length - natOnly.length) + '</b> players the table covers every competition. For <b>' + leagueOnly.length + '</b> the article has no such table, or its table is less complete than the infobox' +
    (leagueOnly.length ? ' (' + someNames(leagueOnly, 8) + ')' : '') + ', so their matches and goals are the infobox totals — league matches, sometimes with state leagues — plus the national team; cup and continental matches may be missing.' +
    (natOnly.length ? ' For <b>' + natOnly.length + '</b> the article gives no club appearances at all' + (natOnly.length ? ' (' + someNames(natOnly, 8) + ')' : '') + ', so only the national team is counted.' : '') +
    ' The player card says which case applies. Where the article\'s own total row disagrees with its season rows by a match or two, the season rows are used, so that the year-by-year figures add up to the total on the card.</li>' +
    '<li><b>Assists, hat-tricks, scoring streak, clean sheets, penalties and minutes</b> are counted in the matches of the player\'s Transfermarkt match list. The lists are complete for recent players and thin for older ones' +
    (thin.length ? ': ' + thin.slice(0, 5).map(p => esc(p.n) + ' has ' + pct(p)).join(', ') + (thin.length > 5 ? ' and ' + (thin.length - 5) + ' more' : '') : '') +
    '. The player card shows how much of the career the list holds. For the thin ones the numbers are a floor, not a career total.' +
    (noData.length ? ' <b>' + noData.length + '</b> players have no Transfermarkt profile (' + someNames(noData, 8) + '): their cards show the Wikipedia figures alone.' : '') + '</li>' +
    '<li><b>Penalties</b> are penalty kicks, shoot-outs not counted. The accuracy ranking only includes players with at least 20 penalties scored.</li>' +
    '<li><b>Market value</b> is the figure Transfermarkt shows on the player\'s profile, downloaded on ' + niceDate(META.built || '') + '; the card gives the date the figure was last set. It is a snapshot, not a history. Players the site lists without a value — most retired players — are left out of the ranking.</li>' +
    '<li><b>Titles</b> follow Transfermarkt\'s titles page. Youth titles, second-tier titles and Olympic medals are left out. Click a title on the card for the years it was won. A zero can mean “none in the list” rather than “none in the career”.</li>' +
    '<li><b>Positions.</b> Every player is filed under one position — attacker, midfielder, defender or goalkeeper — the one they are known for. The card also shows how the matches were split between the detailed positions.</li>' +
    '<li><b>The year-by-year chart</b> is shown for <b>' + (tl.all + tl.club) + '</b> of ' + PLAYERS.length + ' players: for ' + tl.all + ' it has club and national-team matches by year, for ' + tl.club + ' the club seasons only. It is left out when the article\'s season rows do not add up to the total, so that it never contradicts the numbers on the card.</li>';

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
      if (e.key === 'ArrowLeft') { if (navRandom) randomPlayer(); else $('#m-prev').click(); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { if (navRandom) randomPlayer(); else $('#m-next').click(); e.preventDefault(); }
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
