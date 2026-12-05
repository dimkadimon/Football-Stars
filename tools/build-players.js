#!/usr/bin/env node
// Builds src/data/players.js from the files downloaded by tools/fetch-players.js.
//
//   node tools/build-players.js <dir>
//
// What comes from where
//   Wikipedia (CC BY-SA 4.0): matches and goals (the career-statistics table: every senior club competition,
//     plus the senior national team from the infobox), clubs, career years, birth year, country.
//   Transfermarkt: assists, hat-tricks, the longest scoring streak, tackles, clean sheets, penalties, minutes,
//     the positions played, and the list of titles and individual awards.
//   Guinness World Records (tools/records.js): the few goals with an officially measured distance.
const fs = require('fs');
const path = require('path');
const LIST = require('./players-list.js');
const COUNTRIES = require('./countries.js');
const RECORDS = require('./records.js');

const NOW = new Date().toISOString().slice(0, 10);
const CURRENT_YEAR = +NOW.slice(0, 4);

/* ---------------- wikitext helpers ---------------- */
function clean(s) {
  return String(s)
    .replace(/<ref[^>]*\/>/gi, '')
    .replace(/<ref[\s\S]*?<\/ref>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\{\{(?:efn|sfn|cite|citation|efn-ua|efn-lr|NFT|fb|flagicon|flagicon2|MedalSport|MedalCountry|MedalCompetition|Medal)\b[^{}]*\}\}/gi, '')
    .replace(/\{\{(?:nowrap|small|nts|resize|columns|lang|ill|bigger)\b\|([^{}]*)\}\}/gi, '$1')
    .replace(/\{\{(?:hlist|plainlist|ubl|unbulleted list|flatlist|bulleted list)\b\|([^{}]*)\}\}/gi, function (m, inner) { return inner.replace(/\s*\|\s*/g, ', '); })
    .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '')
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/'{2,}/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/[–—−]/g, '-')
    .trim();
}
const num = s => /^\d[\d,]*\+?$/.test(s) ? parseInt(s.replace(/[,+]/g, ''), 10) : null;
const firstNum = s => { const m = /(\d[\d,]*)/.exec(clean(s)); return m ? parseInt(m[1].replace(/,/g, ''), 10) : null; };
// the cells of one table row (the row text without its leading |-)
function cells(row) {
  const s = row.replace(/\[\[[^\]]*\]\]/g, m => m.replace(/\|/g, '\u0001')).replace(/\{\{[^{}]*\}\}/g, m => m.replace(/\|/g, '\u0001'));
  const out = [];
  s.split('\n').forEach(line => {
    const t = line.trim();
    if (!t || t[0] !== '|' && t[0] !== '!') return;
    t.slice(1).split(/\|\||!!/).forEach(part => {
      let c = part;
      const m = /^([^|]*)\|(.*)$/.exec(c);
      if (m && (m[1].trim() === '' || /=/.test(m[1]))) c = m[2];          // cell attributes
      out.push(clean(c.replace(/\u0001/g, '|')));
    });
  });
  return out;
}
const tables = text => { const out = []; const re = /\{\|[\s\S]*?\|\}/g; let m; while ((m = re.exec(text))) out.push(m[0]); return out; };
function section(text, titleRe) {
  const m = new RegExp('^==+\\s*' + titleRe + '\\s*==+\\s*$', 'm').exec(text);
  if (!m) return null;
  const rest = text.slice(m.index + m[0].length);
  const next = /^==[^=]/m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}
function subSection(text, titleRe) {
  const m = new RegExp('^===+\\s*' + titleRe + '\\s*===+\\s*$', 'm').exec(text);
  if (!m) return null;
  const rest = text.slice(m.index + m[0].length);
  const next = /^===/m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}
// the club table of the career-statistics section: every season row ends with the season's total apps and goals
function isClubTable(t) {
  const head = t.slice(0, 1200);
  if (/international goals|national team|managerial|by national/i.test(head)) return false;
  return /by club/i.test(head) || (/\|?\s*Club\s*(\|\||\n|!!)/.test(head) && /Season/.test(head));
}
function clubTotals(text) {
  const sec = section(text, 'Career statistics') || section(text, 'Playing statistics') || section(text, 'Statistics') || section(text, 'Club statistics');
  if (!sec) return null;
  const club = subSection(sec, 'Club') || sec;
  let apps = 0, goals = 0, rows = 0, career = null;
  for (const t of tables(club)) {
    if (!isClubTable(t)) continue;
    for (const row of t.split(/\n\|-/).slice(1)) {
      const c = cells(row);
      if (!c.length) continue;
      const nums = c.map(num).filter(x => x !== null);
      if (nums.length < 2) continue;
      const label = c.slice(0, 2).join(' ').trim();
      if (/^career total/i.test(label)) { career = { apps: nums[nums.length - 2], goals: nums[nums.length - 1] }; continue; }
      if (/total/i.test(c[0])) continue;                                  // a club's total row: its season rows already count
      if (!/\d{4}/.test(c.join(' '))) continue;                           // header
      apps += nums[nums.length - 2]; goals += nums[nums.length - 1]; rows++;
    }
  }
  if (career) return { apps: career.apps, goals: career.goals };
  return rows ? { apps, goals } : null;
}
// the text of the template that starts at `start`, up to its closing braces
function templateAt(text, start) {
  let depth = 0;
  for (let i = start; i < text.length - 1; i++) {
    if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; }
    else if (text[i] === '}' && text[i + 1] === '}') { depth--; i++; if (!depth) return text.slice(start, i + 1); }
  }
  return text.slice(start);
}
// the fields of a template: { name: [value, ...] } in the order they are written; pipes inside links and templates are kept
function parseTemplate(tpl) {
  let out = '', t = 0, l = 0;                 // the template's own braces are the first level
  for (let i = 0; i < tpl.length; i++) {
    const c = tpl[i], d = tpl[i + 1];
    if (c === '{' && d === '{') { t++; out += c + d; i++; }
    else if (c === '}' && d === '}') { t = Math.max(0, t - 1); out += c + d; i++; }
    else if (c === '[' && d === '[') { l++; out += c + d; i++; }
    else if (c === ']' && d === ']') { l = Math.max(0, l - 1); out += c + d; i++; }
    else out += c === '|' && (t > 1 || l > 0) ? '\u0001' : c;      // only the pipes of nested templates and links are kept
  }
  const fields = {};
  out.split('|').forEach(part => {
    const m = /^\s*([\w\s-]+?)\s*=\s*([\s\S]*)$/.exec(part);
    if (!m) return;
    const key = m[1].trim();
    (fields[key] = fields[key] || []).push(m[2].replace(/\u0001/g, '|').trim());
  });
  return fields;
}
// the infobox that has the player's clubs: some articles wrap it in an "Infobox person"
function infobox(text) {
  let best = null;
  const re = /\{\{Infobox/g; let m;
  while ((m = re.exec(text))) {
    const fields = parseTemplate(templateAt(text, m.index));
    const has = re2 => Object.keys(fields).some(k => re2.test(k));
    if (has(/^clubs\d+$/) && (has(/^caps\d+$/) || has(/^national_?team\d+$/))) return fields;
    if (!best && has(/^national_?team\d+$/)) best = fields;
  }
  return best || {};
}
const fields = (box, name) => { const re = new RegExp('^' + name + '$'); return Object.keys(box).filter(k => re.test(k)).map(k => box[k][0]); };
function years(s) {
  const t = clean(s);
  const m = /(\d{4})\s*-\s*(\d{2,4})?/.exec(t);
  if (!m) { const y = /(\d{4})/.exec(t); return y ? [+y[1], +y[1]] : null; }
  const from = +m[1];
  if (!m[2]) return [from, null];                                         // still at the club
  let to = m[2].length === 4 ? +m[2] : Math.floor(from / 100) * 100 + +m[2];
  if (to < from) to += 100;
  return [from, to];
}
const YOUTH = /\b(under[- ]?\d{2}|u-?\d{2}|olympic|b|c|amateur|youth)\b/i;
function countryOf(team) {
  return clean(team)
    .replace(/\s+(men's\s+)?national\s+(football|soccer)\s+team$/i, '')
    .replace(/\s+national\s+team$/i, '')
    .trim();
}
function positionFromText(s) {
  const t = clean(s).toLowerCase();
  if (/goalkeeper/.test(t)) return 'G';
  if (/midfield|playmaker/.test(t)) return 'M';
  if (/defender|back|sweeper|libero|stopper/.test(t)) return 'D';
  return 'A';
}

/* ---------------- Transfermarkt ---------------- */
const SENIOR_CLUB = new Set([1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 13, 14, 21, 22, 24]);   // tiers, cups, super cups, international cups, play-offs
const SENIOR_NATION = new Set([11, 19]);                                             // national team and its qualifiers
const POSITIONS = { 1: ['GK', 'Goalkeeper', 'G'], 2: ['SW', 'Sweeper', 'D'], 3: ['CB', 'Centre-Back', 'D'], 4: ['LB', 'Left-Back', 'D'], 5: ['RB', 'Right-Back', 'D'],
  6: ['DM', 'Defensive Midfield', 'M'], 7: ['CM', 'Central Midfield', 'M'], 8: ['RM', 'Right Midfield', 'M'], 9: ['LM', 'Left Midfield', 'M'], 10: ['AM', 'Attacking Midfield', 'M'],
  11: ['LW', 'Left Winger', 'A'], 12: ['RW', 'Right Winger', 'A'], 13: ['SS', 'Second Striker', 'A'], 14: ['CF', 'Centre-Forward', 'A'] };

function tmStats(games) {
  const rows = [];
  for (const g of games) {
    const gi = g.gameInformation || {}, st = g.statistics || {};
    const gen = st.generalStatistics || {}, goal = st.goalStatistics || {}, time = st.playingTimeStatistics || {}, duel = st.duelStatistics || {};
    if (gen.participationState !== 'played' || !(time.playedMinutes > 0)) continue;
    const type = gi.competitionTypeId, nat = !!gi.isNationalGame;
    if (!(nat ? SENIOR_NATION.has(type) : SENIOR_CLUB.has(type))) continue;          // youth and reserve football are left out
    const date = gi.date && gi.date.dateTimeUTC ? gi.date.dateTimeUTC : '';
    const club = g.clubsInformation && g.clubsInformation.club ? g.clubsInformation.club : {};
    rows.push({ date, goals: goal.goalsScoredTotal || 0, assists: goal.assists || 0, minutes: time.playedMinutes, pos: gen.positionId || 0,
      tackles: duel.tackles || 0, tacklesWon: duel.tacklesWon || 0, pens: goal.penaltyShooterGoalsScored || 0,
      conceded: typeof club.opponentGoalsTotal === 'number' ? club.opponentGoalsTotal : null });
  }
  rows.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const sum = f => rows.reduce((a, r) => a + f(r), 0);
  // the longest run of consecutive appearances with at least one goal
  let streak = 0, best = 0, bestFrom = '', bestTo = '', bestGoals = 0, runGoals = 0, runFrom = '';
  rows.forEach(r => {
    if (r.goals > 0) { if (!streak) { runFrom = r.date; runGoals = 0; } streak++; runGoals += r.goals; if (streak > best) { best = streak; bestFrom = runFrom; bestTo = r.date; bestGoals = runGoals; } }
    else streak = 0;
  });
  const byYear = {}, pos = {}, lines = {};
  let tackleYear = null, cleanSheets = 0;
  rows.forEach(r => {
    const y = +r.date.slice(0, 4);
    if (y) { const o = byYear[y] = byYear[y] || [0, 0]; o[0]++; o[1] += r.goals; }
    if (r.pos) { pos[r.pos] = (pos[r.pos] || 0) + 1; const c = POSITIONS[r.pos][2]; lines[c] = (lines[c] || 0) + 1; }
    if (r.tackles > 0 && (!tackleYear || y < tackleYear)) tackleYear = y;
    if (r.pos === 1 && r.conceded === 0 && r.minutes >= 60) cleanSheets++;
  });
  const posSorted = Object.keys(pos).map(Number).sort((a, b) => pos[b] - pos[a]);
  const posTotal = posSorted.reduce((a, k) => a + pos[k], 0) || 1;      // the matches that list a position
  const years = Object.keys(byYear).map(Number).sort((a, b) => a - b);
  return {
    matches: rows.length, goals: sum(r => r.goals), assists: sum(r => r.assists), minutes: sum(r => r.minutes), pens: sum(r => r.pens),
    hatTricks: rows.filter(r => r.goals >= 3).length, tackles: sum(r => r.tackles), tacklesWon: sum(r => r.tacklesWon), tackleYear, cleanSheets,
    streak: best, streakFrom: bestFrom.slice(0, 10), streakTo: bestTo.slice(0, 10), streakGoals: bestGoals,
    first: rows.length ? rows[0].date.slice(0, 10) : '', last: rows.length ? rows[rows.length - 1].date.slice(0, 10) : '',
    mainPos: posSorted.length ? posSorted[0] : 0, posTotal, pos: posSorted.map(p => [POSITIONS[p][0], Math.round(100 * pos[p] / posTotal)]),
    lines: Object.keys(lines).sort((a, b) => lines[b] - lines[a] || a.localeCompare(b)).filter((c, i) => i === 0 || lines[c] / posTotal >= 0.25),
    years: years.map(y => [y, byYear[y][0], byYear[y][1]])
  };
}

// what kind of title or award a heading of the titles page is
function trophyKind(name) {
  const n = name.toLowerCase();
  if (/ballon d'?or/.test(n)) return 'bd';
  if (/top goal scorer/.test(n)) return 'ts';
  if (/tm-player/.test(n)) return 'ind';                                     // the site's own award counts as an individual award
  if (/footballer of the year|player of the year|player of the season|best player|the best fifa|fifa world player|golden boot|golden shoe|golden boy|golden ball|golden glove|mvp|most valuable|pusk[aá]s|onze d|onyx|world soccer|player of the (month|century|tournament)|kopa|bravo|best young|football player of the year|player of the tournament/.test(n)) return 'ind';
  if (/under-\d{2}|u-?\d{2}\b|olympic|youth|junior|medal|second (tier|league|division)|2nd tier|zweitliga|2\. liga|serie b|segunda/.test(n)) return 'skip';
  return 'team';
}

/* ---------------- one player ---------------- */
function buildPlayer(title, expected, wiki, tm) {
  const text = wiki.wikitext, box = infobox(text);
  const problems = [];
  // clubs
  const clubs = [];
  const yearsF = fields(box, 'years\\d+'), clubsF = fields(box, 'clubs\\d+'), capsF = fields(box, 'caps\\d+'), goalsF = fields(box, 'goals\\d+');
  for (let i = 0; i < clubsF.length; i++) {
    const y = years(yearsF[i] || ''), name = clean(clubsF[i] || '').replace(/\s*\(loan\)\s*$/i, '');
    if (!name || !y) continue;
    clubs.push({ name, from: y[0], to: y[1], apps: firstNum(capsF[i] || '') || 0, goals: firstNum(goalsF[i] || '') || 0 });
  }
  // national teams: the senior one only
  const natYears = fields(box, 'national_?years\\d+'), natTeams = fields(box, 'national_?team\\d+'), natCaps = fields(box, 'national_?caps\\d+'), natGoals = fields(box, 'national_?goals\\d+');
  const senior = [];
  for (let i = 0; i < natTeams.length; i++) {
    const name = clean(natTeams[i] || '');
    if (!name || YOUTH.test(name)) continue;
    senior.push({ name: countryOf(name), caps: firstNum(natCaps[i] || '') || 0, goals: firstNum(natGoals[i] || '') || 0, years: years(natYears[i] || '') });
  }
  senior.sort((a, b) => b.caps - a.caps);
  const nat = senior[0] || { name: '', caps: 0, goals: 0, years: null };
  // club totals: every competition when the career table has them, the league alone when it does not
  const table = clubTotals(text), leagueApps = clubs.reduce((a, c) => a + c.apps, 0), leagueGoals = clubs.reduce((a, c) => a + c.goals, 0);
  let clubApps = leagueApps, clubGoals = leagueGoals, scope = 'league';
  if (table && table.apps >= leagueApps) { clubApps = table.apps; clubGoals = table.goals; scope = 'all'; }
  else if (table) { scope = 'box'; problems.push('the career table has fewer matches (' + table.apps + ') than the infobox total (' + leagueApps + '): the infobox total is used'); }
  // years
  const starts = clubs.map(c => c.from).concat(senior.map(s => s.years ? s.years[0] : null)).filter(Boolean);
  const ends = clubs.map(c => c.to).concat(senior.map(s => s.years ? s.years[1] : null)).filter(Boolean);
  const t = tm ? tmStats(tm.games) : null;
  let from = starts.length ? Math.min(...starts) : (t ? +t.first.slice(0, 4) : 0);
  let to = ends.length ? Math.max(...ends) : (t ? +t.last.slice(0, 4) : 0);
  if (t && t.last) to = Math.max(to, +t.last.slice(0, 4));
  const openEnded = clubs.some(c => c.to === null) || senior.some(s => s.years && s.years[1] === null);
  if (openEnded) to = Math.max(to, t && t.last ? +t.last.slice(0, 4) : CURRENT_YEAR);
  if (!to || to > CURRENT_YEAR) to = t && t.last ? +t.last.slice(0, 4) : CURRENT_YEAR;
  if (!from || from > to) { from = t && t.first ? +t.first.slice(0, 4) : to; problems.push('no career years'); }
  const decades = [];
  for (let d = Math.floor(from / 10) * 10; d <= to; d += 10) decades.push(d);
  // position: the line the player played most, plus every other line that took a quarter of the matches
  const textPos = positionFromText(fields(box, 'position')[0] || '');
  const main = t && t.mainPos ? POSITIONS[t.mainPos] : null;
  const derived = t && t.lines.length ? t.lines : [textPos];
  const category = expected || (main ? main[2] : textPos);
  const lines = [category].concat(derived.filter(c => c !== category));
  if (expected && derived.indexOf(expected) < 0) problems.push('position: listed as ' + expected + ', the match list says ' + derived.join('/') + (main ? ' (' + main[1] + ')' : ' (from the article text: "' + clean(fields(box, 'position')[0] || '') + '")'));
  // country
  let country = nat.name, code = COUNTRIES[country];
  if (!code) { const alt = (wiki.countries || []).find(c => COUNTRIES[c]); if (alt) { country = alt; code = COUNTRIES[alt]; } }
  if (!code) { code = 'UNK'; problems.push('country not recognised: "' + nat.name + '" / ' + JSON.stringify(wiki.countries)); }
  // titles
  const trophies = (tm ? tm.titles : []).map(x => [x.name, x.count, trophyKind(x.name)]);
  const total = kind => trophies.filter(x => x[2] === kind).reduce((a, x) => a + x[1], 0);
  const known = trophies.filter(x => x[2] !== 'skip');
  const record = RECORDS.longestGoals[title];
  const name = tm && tm.name ? tm.name.replace(/^#\d+\s+/, '').trim() : title.replace(/\s*\([^)]*\)\s*$/, '');
  const p = {
    id: 0, n: name, w: title, t: wiki.tmId, c: code, cn: country || (wiki.countries || [])[0] || '', b: wiki.birth ? +wiki.birth.slice(1, 5) : (firstNum(fields(box, 'birth_date')[0] || '') || 0),
    p: category, pc: lines, ps: main ? main[0] : '', pn: main ? main[1] : clean(fields(box, 'position')[0] || ''), pp: t ? t.pos : [], pq: t ? t.posTotal : 0,
    y: [from, to], e: decades,
    m: clubApps + nat.caps, g: clubGoals + nat.goals, cm: clubApps, cg: clubGoals, im: nat.caps, ig: nat.goals, sc: scope,
    a: t ? t.assists : null, h: t ? t.hatTricks : null, ls: t ? t.streak : null, lsd: t && t.streak ? [t.streakFrom, t.streakTo, t.streakGoals] : null,
    tw: t ? t.tacklesWon : null, tk: t ? t.tackles : null, ty: t ? t.tackleYear : null, cs: t && category === 'G' ? t.cleanSheets : null,
    pen: t ? t.pens : null, min: t ? t.minutes : null, tm: t ? t.matches : null,
    bd: total('bd'), it: total('ind'), tt: total('team'), ts: total('ts'), tr: known,
    cl: clubs.map(c => c.name), yr: t ? t.years : []
  };
  if (record) { p.lg = record.m; p.lgn = record.note; p.lk = record.kind; p.lgs = record.source; }
  // no figures in the article: take the matches and goals from the match list
  if (!(p.m > 0) && t && t.matches) { p.m = t.matches; p.g = t.goals; p.cm = t.matches - nat.caps; p.cg = t.goals - nat.goals; p.sc = 'tm'; }
  // checks
  if (!(p.m > 0)) problems.push('no matches');
  if (p.g > p.m * 9) problems.push('more goals than a match can hold');
  if (p.cm < leagueApps) problems.push('club matches below the league total');
  if (t && (p.sc === 'all' || p.sc === 'tm') && (t.matches < 0.6 * p.m || t.matches > 1.5 * p.m)) problems.push('Transfermarkt has ' + t.matches + ' matches, Wikipedia ' + p.m);
  return { player: p, problems, titleInfo: trophies };
}

/* ---------------- all players ---------------- */
const dir = process.argv[2];
if (!dir) { console.log('usage: node tools/build-players.js <dir>'); process.exit(1); }
const wiki = JSON.parse(fs.readFileSync(path.join(dir, 'wiki.json'), 'utf8'));
const players = [], report = [], kinds = {};
let noTm = [];
for (const [title, expected] of LIST) {
  const w = wiki[title];
  if (!w) { console.error('missing article: ' + title); process.exit(1); }
  const file = path.join(dir, 'tm', (w.tmId || 'none') + '.json');
  const tm = w.tmId && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (!tm) noTm.push(title);
  const { player, problems, titleInfo } = buildPlayer(title, expected, w, tm);
  titleInfo.forEach(x => { const k = x[2] + ' | ' + x[0]; kinds[k] = (kinds[k] || 0) + 1; });
  player.id = players.length;
  players.push(player);
  if (problems.length) report.push(player.n + ': ' + problems.join('; '));
}
if (noTm.length) console.log('no Transfermarkt data for ' + noTm.length + ' players: ' + noTm.join(', '));

const by = k => players.reduce((o, p) => { o[p[k]] = (o[p[k]] || 0) + 1; return o; }, {});
const meta = {
  built: NOW, count: players.length, positions: by('p'), countries: Object.keys(by('c')).length,
  scopes: { all: players.filter(p => p.sc === 'all').length, box: players.filter(p => p.sc === 'box').length, league: players.filter(p => p.sc === 'league').length },
  decades: [...new Set(players.flatMap(p => p.e))].sort(),
  sources: [
    { name: 'Wikipedia', url: 'https://en.wikipedia.org', licence: 'CC BY-SA 4.0', for: 'matches, goals, clubs, career years, birth year, country' },
    { name: 'Transfermarkt', url: 'https://www.transfermarkt.com', licence: '© Transfermarkt; used with attribution', for: 'assists, hat-tricks, scoring streaks, tackles, clean sheets, penalties, minutes, positions, titles and awards' },
    { name: 'Guinness World Records', url: RECORDS.source, licence: 'cited', for: 'the measured distance of the record goals' },
    { name: 'ESPN and The18', url: 'https://www.espn.com/soccer/story/_/id/38769941/', licence: 'cited', for: 'the reported distance of other famous long-range goals' }
  ]
};
const out = '/* Generated by tools/build-players.js on ' + NOW + ' from the sources listed in PLAYER_META. Do not edit. */\n' +
  'const PLAYERS = ' + JSON.stringify(players) + ';\n' +
  'const PLAYER_META = ' + JSON.stringify(meta) + ';\n';
fs.mkdirSync(path.join(__dirname, '..', 'src', 'data'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '..', 'src', 'data', 'players.js'), out);
console.log('scopes: ' + JSON.stringify(meta.scopes));
console.log('src/data/players.js written: ' + out.length + ' bytes, ' + players.length + ' players; ' + meta.scopes.all + ' with every competition, ' + meta.scopes.box + ' with the infobox total, ' + meta.scopes.league + ' with league and country only');
console.log('positions: ' + JSON.stringify(meta.positions) + '; countries: ' + meta.countries + '; decades: ' + meta.decades.join(', '));
if (report.length) console.log('check these (' + report.length + '):\n  ' + report.join('\n  '));
if (process.argv.includes('--titles')) console.log('titles by kind:\n  ' + Object.keys(kinds).sort().map(k => k + ' ×' + kinds[k]).join('\n  '));
