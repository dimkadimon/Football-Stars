#!/usr/bin/env node
// Builds src/data/players.js from the files downloaded by tools/fetch-players.js.
//
//   node tools/build-players.js <dir>
//
// What comes from where
//   Wikipedia (CC BY-SA 4.0): matches and goals (the career-statistics table: every senior club competition,
//     plus the senior national team from the infobox), the year-by-year timeline, clubs, career years, birth year, country.
//   Transfermarkt: assists, hat-tricks, the longest scoring streak, clean sheets, penalties, minutes,
//     the positions played, and the list of titles and individual awards with the years they were won.
const fs = require('fs');
const path = require('path');
const LIST = require('./players-list.js');
const COUNTRIES = require('./countries.js');
const NAMES = COUNTRIES.NAMES;

const NOW = new Date().toISOString().slice(0, 10);
const CURRENT_YEAR = +NOW.slice(0, 4);

/* ---------------- wikitext helpers ---------------- */
function clean(s) {
  return String(s)
    .replace(/<ref[^>]*\/>/gi, '')
    .replace(/<ref[\s\S]*?<\/ref>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\{\{(?:efn|sfn|cite|citation|efn-ua|efn-lr|NFT|fb|flagicon|flagicon2|MedalSport|MedalCountry|MedalCompetition|Medal|refn|ref label|Cref2?|note|r|double|abbr|Abbr)\b[^{}]*\}\}/gi, '')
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
// a number in a table cell: "1,011", "538+", "14{{ref label|note|A|A}}"; not "38*" or "14+15*"
const num = s => { const t = String(s).replace(/\{\{[^{}]*\}\}/g, '').replace(/\[[^\]]*\]/g, '').trim(); return /^\d[\d,]*\+?$/.test(t) ? parseInt(t.replace(/[,+]/g, ''), 10) : null; };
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
const careerSection = text => section(text, 'Career statistics') || section(text, 'Playing statistics') || section(text, 'Statistics') || section(text, 'Club statistics');
const SEASON = /^(\d{4})(?:\s*-\s*(\d{2,4}))?/;       // "2013", "2003-04", "2026-27{{cite web"
const YEAR = /^(\d{4})$/;
// The club table holds three figures for the same total: the season rows, the total row of each club and the
// overall total (a row called "Career total", or the last row of a table when that is a total row). Any of the
// three can be out of date in the article. The season rows are the data: when they are complete they are the
// total, unless they are far from the overall total (then the overall total is used). A year-by-year timeline
// is only kept when the season rows were used and every season row could be placed in a year.
function clubTable(text) {
  const sec = careerSection(text);
  if (!sec) return null;
  const club = subSection(sec, 'Club') || sec;
  const byYear = {};
  let rows = [0, 0], seen = 0, skipped = 0, clubTotal = [0, 0], career = null;
  for (const t of tables(club)) {
    if (!isClubTable(t)) continue;
    const parsed = [];
    for (const row of t.split(/\n\|-/).slice(1)) {
      const c = cells(row);
      if (!c.length) continue;
      const nums = c.map(num).filter(x => x !== null);
      if (nums.length < 2) continue;
      // a season row ends with its total; when the last two cells hold something that is not a number ("38*", "5[a]") the row is not trusted
      const lastTwo = c.slice(-2), doubtful = lastTwo.some(x => x !== '' && num(x) === null);
      parsed.push({ c, apps: nums[nums.length - 2], goals: nums[nums.length - 1], doubtful, total: /total/i.test(c[0]) || /total/i.test(c[1] || ''), career: /^career total/i.test((c[0] + ' ' + (c[1] || '')).trim()) });
    }
    const last = parsed[parsed.length - 1];
    parsed.forEach(r => {
      if (r.career || (r === last && r.total)) { career = career || [0, 0]; career[0] += r.apps; career[1] += r.goals; return; }   // the overall total of this table
      if (r.total) { clubTotal[0] += r.apps; clubTotal[1] += r.goals; return; }
      seen++;
      const m = SEASON.exec(r.c[0]) || SEASON.exec(r.c[1] || '');
      if (!m || r.doubtful) { skipped++; return; }
      const o = byYear[+m[1]] = byYear[+m[1]] || [0, 0];
      o[0] += r.apps; o[1] += r.goals; rows[0] += r.apps; rows[1] += r.goals;
    });
  }
  if (!career && !clubTotal[0] && !seen) return null;
  const same = (a, b) => !!a && a[0] === b[0] && a[1] === b[1];
  const near = (a, b) => !!a && !!b && Math.abs(a[0] - b[0]) <= Math.max(2, 0.01 * b[0]) && Math.abs(a[1] - b[1]) <= Math.max(1, 0.01 * b[1]);
  let pick;
  if (seen && !skipped && (same(rows, career) || same(rows, clubTotal) || near(rows, career) || (!career && !clubTotal[0]))) pick = rows;
  else pick = career || (clubTotal[0] ? clubTotal : rows);
  const fromRows = pick === rows;
  return { apps: pick[0], goals: pick[1], byYear: fromRows && !skipped ? byYear : null, fromRows, career };
}
// The national-team table of the career-statistics section: the caps and goals of the senior team by year.
// Rows of youth teams and of other countries are left out; "West Germany" and "Germany" are the same country.
const teamCode = name => {
  const t = clean(name);
  if (YOUTH.test(t)) return null;
  for (const part of t.split(/\s*\/\s*/)) if (COUNTRIES[part]) return COUNTRIES[part];
  return null;
};
function nationalTable(text, code) {
  const sec = careerSection(text);
  if (!sec) return null;
  const club = subSection(sec, 'Club');
  const rest = club ? sec.replace(club, '') : sec;
  const byYear = {};
  let sum = [0, 0], seen = 0, skipped = 0;
  for (const t of tables(rest)) {
    const head = t.slice(0, 900);
    if (!/Year/.test(head) || !/Apps/.test(head) || !(/national team/i.test(head) || /by year/i.test(head)) || /manager/i.test(head)) continue;
    let cur = null;
    for (const row of t.split(/\n\|-/).slice(1)) {
      const c = cells(row);
      if (!c.length) continue;
      if (c[0] && !YEAR.test(c[0]) && !/^(apps|goals|total)/i.test(c[0]) && (YOUTH.test(c[0]) || teamCode(c[0]))) cur = c[0];   // the team of this block of rows
      if (/total/i.test(c.join(' '))) continue;
      const i = c.findIndex(x => YEAR.test(x));
      if (i < 0) continue;
      const n = c.slice(i + 1).map(num).filter(x => x !== null);
      if (n.length < 2 || n.length % 2) { skipped++; continue; }
      if (cur && teamCode(cur) !== code) continue;                                                   // youth teams and other countries
      seen++;
      const o = byYear[+c[i]] = byYear[+c[i]] || [0, 0];
      o[0] += n[n.length - 2]; o[1] += n[n.length - 1]; sum[0] += n[n.length - 2]; sum[1] += n[n.length - 1];
    }
  }
  return seen ? { byYear, sum, skipped } : null;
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
// the values of fields like years1, clubs1, caps1 … keyed by their number, so that a row with a missing field does not shift the rows after it
const numbered = (box, name) => { const re = new RegExp('^' + name + '(\\d+)$'), out = {}; Object.keys(box).forEach(k => { const m = re.exec(k); if (m) out[+m[1]] = box[k][0]; }); return out; };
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
const words = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z]+/).filter(Boolean);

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
    const gen = st.generalStatistics || {}, goal = st.goalStatistics || {}, time = st.playingTimeStatistics || {};
    if (gen.participationState !== 'played' || !(time.playedMinutes > 0)) continue;
    const type = gi.competitionTypeId, nat = !!gi.isNationalGame;
    if (!(nat ? SENIOR_NATION.has(type) : SENIOR_CLUB.has(type))) continue;          // youth and reserve football are left out
    const date = gi.date && gi.date.dateTimeUTC ? gi.date.dateTimeUTC : '';
    const club = g.clubsInformation && g.clubsInformation.club ? g.clubsInformation.club : {};
    rows.push({ date, goals: goal.goalsScoredTotal || 0, assists: goal.assists || 0, minutes: time.playedMinutes, pos: gen.positionId || 0,
      pens: goal.penaltyShooterGoalsScored || 0, penAttempts: goal.penaltyShooterAttempts || 0,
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
  const pos = {}, lines = {};
  let cleanSheets = 0;
  rows.forEach(r => {
    const y = +r.date.slice(0, 4);
    if (r.pos) { pos[r.pos] = (pos[r.pos] || 0) + 1; const c = POSITIONS[r.pos][2]; lines[c] = (lines[c] || 0) + 1; }
    if (r.pos === 1 && r.conceded === 0 && r.minutes >= 60) cleanSheets++;
  });
  const posSorted = Object.keys(pos).map(Number).sort((a, b) => pos[b] - pos[a]);
  const posTotal = posSorted.reduce((a, k) => a + pos[k], 0) || 1;      // the matches that list a position
  // whole percentages that add up to exactly 100 (largest remainder); a position under 1% is left out
  const shares = (() => {
    const exact = posSorted.map(p => 100 * pos[p] / posTotal), out = exact.map(Math.floor);
    const left = 100 - out.reduce((a, x) => a + x, 0);
    exact.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]).slice(0, left).forEach(x => { out[x[1]]++; });
    return out;
  })();
  return {
    matches: rows.length, goals: sum(r => r.goals), assists: sum(r => r.assists), minutes: sum(r => r.minutes), pens: sum(r => r.pens), penAttempts: sum(r => r.penAttempts),
    hatTricks: rows.filter(r => r.goals >= 3).length, cleanSheets,
    streak: best, streakFrom: bestFrom.slice(0, 10), streakTo: bestTo.slice(0, 10), streakGoals: bestGoals,
    first: rows.length ? rows[0].date.slice(0, 10) : '', last: rows.length ? rows[rows.length - 1].date.slice(0, 10) : '',
    mainPos: posSorted.length ? posSorted[0] : 0, posTotal, pos: posSorted.map((p, i) => [POSITIONS[p][0], shares[i]]).filter(x => x[1] > 0),
    lines: Object.keys(lines).sort((a, b) => lines[b] - lines[a] || a.localeCompare(b))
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
// "2023" stays; "18/19" becomes "2018/19"
function seasonLabel(s) {
  const t = String(s || '').trim();
  if (/^\d{4}$/.test(t)) return t;
  const m = /^(\d{2})\/(\d{2})$/.exec(t);
  if (!m) return t;
  const start = (+m[1] <= 30 ? 2000 : 1900) + +m[1];
  const end = (start % 100) <= +m[2] ? Math.floor(start / 100) * 100 + +m[2] : (Math.floor(start / 100) + 1) * 100 + +m[2];
  return start + '/' + (end > start + 1 ? end : m[2]);
}

// the market value as the page shows it: "€200.00M" is 200000000, "€100.0K" is 100000; nothing when there is no value
const euro = s => { const m = /€\s*([\d.,]+)\s*([mk])?/i.exec(String(s || '')); if (!m) return null; const v = parseFloat(m[1].replace(/,/g, '')); return isNaN(v) ? null : Math.round(v * (m[2] ? (m[2].toLowerCase() === 'm' ? 1e6 : 1e3) : 1)); };
// "Last update: 22/07/2026" becomes "2026-07-22"
const isoDate = s => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(s || '')); return m ? m[3] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0') : null; };

/* ---------------- one player ---------------- */
function buildPlayer(title, expected, wiki, tm) {
  const text = wiki.wikitext, box = infobox(text);
  const problems = [];
  // clubs
  const clubs = [];
  const yearsF = numbered(box, 'years'), clubsF = numbered(box, 'clubs'), capsF = numbered(box, 'caps'), goalsF = numbered(box, 'goals');
  Object.keys(clubsF).map(Number).sort((a, b) => a - b).forEach(i => {
    const y = years(yearsF[i] || ''), name = clean(clubsF[i] || '').replace(/\s*\(loan\)\s*$/i, '');
    if (!name || !y) return;
    clubs.push({ name, from: y[0], to: y[1], apps: firstNum(capsF[i] || '') || 0, goals: firstNum(goalsF[i] || '') || 0 });
  });
  // national teams: the senior one only
  const natYears = numbered(box, 'national_?years'), natTeams = numbered(box, 'national_?team'), natCaps = numbered(box, 'national_?caps'), natGoals = numbered(box, 'national_?goals');
  const senior = [];
  Object.keys(natTeams).map(Number).sort((a, b) => a - b).forEach(i => {
    const name = clean(natTeams[i] || '');
    if (!name || YOUTH.test(name)) return;
    senior.push({ name: countryOf(name), caps: firstNum(natCaps[i] || '') || 0, goals: firstNum(natGoals[i] || '') || 0, years: years(natYears[i] || '') });
  });
  senior.sort((a, b) => b.caps - a.caps);
  const nat = senior[0] || { name: '', caps: 0, goals: 0, years: null };
  const t = tm ? tmStats(tm.games) : null;
  // a row that starts long after everything else in the career has ended is a mistake in the article: leave it out
  const lastKnown = Math.max(0, ...clubs.map(c => c.to || 0), ...senior.map(s => s.years && s.years[1] ? s.years[1] : 0), t && t.last ? +t.last.slice(0, 4) : 0);
  for (let i = clubs.length - 1; i >= 0; i--) {
    const c = clubs[i];
    if (c.from > lastKnown + 2) {
      problems.push('the infobox lists ' + c.name + ' from ' + c.from + ', after the career ended in ' + lastKnown + ': the row is left out');
      clubs.splice(i, 1);
    }
  }
  // country: the national team the player represented
  let country = nat.name, code = COUNTRIES[country];
  if (!code) { const alt = (wiki.countries || []).find(c => COUNTRIES[c]); if (alt) { country = alt; code = COUNTRIES[alt]; } }
  if (!code) { code = 'UNK'; problems.push('country not recognised: "' + nat.name + '" / ' + JSON.stringify(wiki.countries)); }
  // the national team's caps and goals by year; like the club table, its rows are the data when they are complete and close to the infobox
  const nt = nationalTable(text, code);
  let natOk = false;
  if (nt && !nt.skipped) {
    const near = Math.abs(nt.sum[0] - nat.caps) <= Math.max(1, 0.01 * nat.caps) && Math.abs(nt.sum[1] - nat.goals) <= Math.max(1, 0.01 * nat.goals);
    if (nt.sum[0] === nat.caps && nt.sum[1] === nat.goals) natOk = true;
    else if (near) {
      problems.push('the infobox gives ' + nat.caps + '/' + nat.goals + ' for ' + nat.name + ', the year table adds up to ' + nt.sum.join('/') + ': the table is used');
      nat.caps = nt.sum[0]; nat.goals = nt.sum[1]; natOk = true;
    }
  }
  // club totals: every competition when the career table has them, the league alone when it does not
  const table = clubTable(text), leagueApps = clubs.reduce((a, c) => a + c.apps, 0), leagueGoals = clubs.reduce((a, c) => a + c.goals, 0);
  let clubApps = leagueApps, clubGoals = leagueGoals, scope = 'league';
  if (table && table.apps >= leagueApps) {
    clubApps = table.apps; clubGoals = table.goals; scope = 'all';
    if (table.fromRows && table.career && (table.career[0] !== table.apps || table.career[1] !== table.goals))
      problems.push('the total row of the table says ' + table.career.join('/') + ', its season rows add up to ' + table.apps + '/' + table.goals + ': the season rows are used');
  }
  else if (table) { scope = 'box'; problems.push('the career table has fewer matches (' + table.apps + ') than the infobox total (' + leagueApps + '): the infobox total is used'); }
  // years
  const starts = clubs.map(c => c.from).concat(senior.map(s => s.years ? s.years[0] : null)).filter(Boolean);
  const ends = clubs.map(c => c.to).concat(senior.map(s => s.years ? s.years[1] : null)).filter(Boolean);
  let from = starts.length ? Math.min(...starts) : (t ? +t.first.slice(0, 4) : 0);
  let to = ends.length ? Math.max(...ends) : (t ? +t.last.slice(0, 4) : 0);
  if (t && t.last) to = Math.max(to, +t.last.slice(0, 4));
  const openEnded = clubs.some(c => c.to === null) || senior.some(s => s.years && s.years[1] === null);
  if (openEnded) to = Math.max(to, t && t.last ? +t.last.slice(0, 4) : CURRENT_YEAR);
  if (!to || to > CURRENT_YEAR) to = t && t.last ? +t.last.slice(0, 4) : CURRENT_YEAR;
  // a spell the article leaves open and that starts later than the last year on record ends in the year it starts
  clubs.concat(senior.map(s => s.years ? { from: s.years[0], to: s.years[1] } : null).filter(Boolean)).forEach(c => { if (c.to === null && c.from > to) to = Math.min(c.from, CURRENT_YEAR); });
  if (!from || from > to) { from = t && t.first ? +t.first.slice(0, 4) : to; problems.push('no career years'); }
  const decades = [];
  for (let d = Math.floor(from / 10) * 10; d <= to; d += 10) decades.push(d);
  // the year-by-year timeline, only when it adds up to the totals exactly
  let yr = [], yrk = '';
  if (scope === 'all' && table.byYear) {
    const ys = Object.keys(table.byYear).map(Number);
    if (natOk) Object.keys(nt.byYear).forEach(y => { if (ys.indexOf(+y) < 0) ys.push(+y); });
    const part = (o, y) => (o && o[y]) || [0, 0];
    yr = ys.sort((a, b) => a - b).map(y => { const c = part(table.byYear, y), n = natOk ? part(nt.byYear, y) : [0, 0]; return [y, c[0] + n[0], c[1] + n[1]]; });
    yrk = natOk ? 'all' : 'club';
  }
  // position: the major line is the one the player is known for; the match list says how the matches were split
  const textPos = positionFromText(fields(box, 'position')[0] || '');
  const main = t && t.mainPos ? POSITIONS[t.mainPos] : null;
  const derived = t ? t.lines : [textPos];
  const category = expected || (main ? main[2] : textPos);
  if (expected && derived.indexOf(expected) < 0) problems.push('position: listed as ' + expected + ', the match list says ' + derived.join('/') + (main ? ' (' + main[1] + ')' : '') + ': the listed position is used');
  // titles, with the seasons they were won in
  const trophies = (tm ? tm.titles : []).map(x => [x.name, x.count, trophyKind(x.name), (x.rows || []).map(r => [seasonLabel(r[0]), r.slice(1).filter(Boolean).join(' · ').trim()])]);
  const total = kind => trophies.filter(x => x[2] === kind).reduce((a, x) => a + x[1], 0);
  const known = trophies.filter(x => x[2] !== 'skip');
  const name = tm && tm.name ? tm.name.replace(/^#\d+\s+/, '').trim() : title.replace(/\s*\([^)]*\)\s*$/, '');
  const wa = words(name), wb = words(title.replace(/\s*\([^)]*\)\s*$/, ''));
  if (wa.length && wb.length && !wa.some(x => wb.some(y => x.slice(0, 4) === y.slice(0, 4)))) problems.push('the Transfermarkt page is called "' + name + '"');
  const patt = t && t.penAttempts >= t.pens ? t.penAttempts : null;
  if (t && t.penAttempts < t.pens) problems.push('the match list has ' + t.pens + ' penalties scored but only ' + t.penAttempts + ' attempts');
  const p = {
    id: 0, n: name, w: title, t: wiki.tmId, c: code, cn: NAMES[code] || country || (wiki.countries || [])[0] || '', b: wiki.birth ? +wiki.birth.slice(1, 5) : (firstNum(fields(box, 'birth_date')[0] || '') || 0),
    p: category, pp: t ? t.pos : [], pq: t ? t.posTotal : 0,
    y: [from, to], e: decades,
    m: clubApps + nat.caps, g: clubGoals + nat.goals, cm: clubApps, cg: clubGoals, im: nat.caps, ig: nat.goals, sc: scope,
    a: t ? t.assists : null, h: t ? t.hatTricks : null, ls: t ? t.streak : null, lsd: t && t.streak ? [t.streakFrom, t.streakTo, t.streakGoals] : null,
    cs: t && category === 'G' ? t.cleanSheets : null,
    pen: t ? t.pens : null, patt: t ? patt : null, min: t ? t.minutes : null, tm: t ? t.matches : null,
    mv: euro(tm && tm.value), mvd: isoDate(tm && tm.valueDate),
    bd: total('bd'), it: total('ind'), tt: total('team'), ts: total('ts'), tr: known,
    cl: clubs.map(c => c.name), sp: clubs.map(c => [c.name, c.from, c.to === null ? to : c.to]),
    ns: nat.name && nat.years ? [nat.name, nat.years[0], nat.years[1] === null ? to : nat.years[1]] : null,
    yr: yr, yrk: yrk
  };
  // no figures in the article: take the matches and goals from the match list
  if (!(p.m > 0) && t && t.matches) { p.m = t.matches; p.g = t.goals; p.cm = t.matches - nat.caps; p.cg = t.goals - nat.goals; p.sc = 'tm'; p.yr = []; p.yrk = ''; }
  // checks
  if (!(p.m > 0)) problems.push('no matches');
  if (p.g > p.m * 9) problems.push('more goals than a match can hold');
  if (p.cm < leagueApps) problems.push('club matches below the league total');
  if (t && (p.sc === 'all' || p.sc === 'tm') && (t.matches < 0.6 * p.m || t.matches > 1.5 * p.m)) problems.push('Transfermarkt has ' + t.matches + ' matches, Wikipedia ' + p.m);
  if (yr.length && (yr.reduce((a, y) => a + y[1], 0) !== p.m || yr.reduce((a, y) => a + y[2], 0) !== p.g) && yrk === 'all') problems.push('the timeline does not add up');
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
  scopes: { all: players.filter(p => p.sc === 'all').length, box: players.filter(p => p.sc === 'box').length, league: players.filter(p => p.sc === 'league').length, tm: players.filter(p => p.sc === 'tm').length },
  timelines: { all: players.filter(p => p.yrk === 'all').length, club: players.filter(p => p.yrk === 'club').length },
  decades: [...new Set(players.flatMap(p => p.e))].sort(),
  sources: [
    { name: 'Wikipedia', url: 'https://en.wikipedia.org', licence: 'CC BY-SA 4.0', for: 'matches, goals, the year-by-year timeline, clubs, career years, birth year, country' },
    { name: 'Transfermarkt', url: 'https://www.transfermarkt.com', licence: '© Transfermarkt; used with attribution', for: 'assists, hat-tricks, scoring streaks, clean sheets, penalties, minutes, positions, titles and awards with their years, market values' }
  ]
};
const out = '/* Generated by tools/build-players.js on ' + NOW + ' from the sources listed in PLAYER_META. Do not edit. */\n' +
  'const PLAYERS = ' + JSON.stringify(players) + ';\n' +
  'const PLAYER_META = ' + JSON.stringify(meta) + ';\n';
fs.mkdirSync(path.join(__dirname, '..', 'src', 'data'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '..', 'src', 'data', 'players.js'), out);
console.log('scopes: ' + JSON.stringify(meta.scopes));
console.log('timelines: ' + JSON.stringify(meta.timelines) + ' (all = club and country by year, club = club seasons only)');
console.log('src/data/players.js written: ' + out.length + ' bytes, ' + players.length + ' players; ' + meta.scopes.all + ' with every competition, ' + meta.scopes.box + ' with the infobox total, ' + meta.scopes.league + ' with league and country only');
console.log('positions: ' + JSON.stringify(meta.positions) + '; countries: ' + meta.countries + '; decades: ' + meta.decades.join(', '));
if (report.length) console.log('check these (' + report.length + '):\n  ' + report.join('\n  '));
if (process.argv.includes('--titles')) console.log('titles by kind:\n  ' + Object.keys(kinds).sort().map(k => k + ' ×' + kinds[k]).join('\n  '));
