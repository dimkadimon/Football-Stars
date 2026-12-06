#!/usr/bin/env node
/*
 * Opens index.html in a headless browser and checks the things a visitor relies on.
 * Run:  NODE_PATH=<playwright node_modules> node tools/smoke-test.js [index.html]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const file = path.resolve(process.argv[2] || path.join(root, 'index.html'));
const url = 'file://' + file;
const failures = [];
const check = (ok, what) => { if (!ok) failures.push(what); console.log((ok ? 'ok   ' : 'FAIL ') + what); };

// the same data the page uses, to work out what the right answer is
const { PLAYERS, PLAYER_META } = new Function(fs.readFileSync(path.join(root, 'src', 'data', 'players.js'), 'utf8') + '\nreturn { PLAYERS, PLAYER_META };')();
const byId = new Map(PLAYERS.map(p => [p.id, p]));
const key = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const GET = {
  m: p => p.m, g: p => p.g, a: p => p.a, h: p => p.h, ls: p => p.ls, bd: p => p.bd,
  ind: p => (p.it == null ? null : p.it + p.ts), tt: p => p.tt, cs: p => p.cs, min: p => p.min, pen: p => p.pen,
  pacc: p => (p.pen != null && p.patt && p.pen >= 20 ? 100 * p.pen / p.patt : null), mv: p => p.mv
};
const n = PLAYERS.length;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  const errors = [], external = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('request', r => { if (!/^(file|data):/.test(r.url())) external.push(r.url()); });

  const count = async () => +(await page.textContent('#count')).match(/\d+/)[0];
  const bars = () => page.$$eval('#chart .bar-row', els => els.map(e => ({
    id: +e.dataset.id, name: e.querySelector('.nm').textContent.trim().replace(/\s+[AMDG]$/, ''), pos: e.querySelector('.pos').textContent.trim(),
    v: (t => { const s = t.replace(/,/g, '').trim(), m = /^€?\s*([\d.]+)([mk])?/i.exec(s); return m ? parseFloat(m[1]) * (m[2] ? (m[2].toLowerCase() === 'm' ? 1e6 : 1e3) : 1) : parseFloat(s); })(e.querySelector('.v').textContent)
  })));
  const open = async id => { await page.goto(url + '#player=' + id); await page.waitForSelector('#modal:not([hidden])'); };

  // ---------------------------------------------------------------- the data itself
  const bad = [];
  PLAYERS.forEach(p => {
    if (!['A', 'M', 'D', 'G'].includes(p.p)) bad.push(p.n + ': position ' + p.p);
    if (!p.sp || !p.sp.length) bad.push(p.n + ': no clubs');
    if (p.tm != null && p.pp && p.pp.length && p.pp.reduce((a, x) => a + x[1], 0) !== 100) bad.push(p.n + ': position shares do not add up to 100');   // no shares at all when no match lists a position
    (p.tr || []).forEach(t => { if (t.length !== 4 || !Array.isArray(t[3]) || t[3].length !== t[1]) bad.push(p.n + ': trophy row ' + t[0]); });
    if (p.yr && p.yr.length > 1) {
      const sm = p.yr.reduce((a, y) => a + y[1], 0), sg = p.yr.reduce((a, y) => a + y[2], 0);
      const tm = p.yrk === 'club' ? p.cm : p.m, tg = p.yrk === 'club' ? p.cg : p.g;
      if (sm !== tm || sg !== tg) bad.push(p.n + ': timeline ' + sm + '/' + sg + ' vs totals ' + tm + '/' + tg);
    }
  });
  check(bad.length === 0, 'the data is consistent: one position each, clubs, position shares, trophy rows, timelines that add up' + (bad.length ? ' — ' + bad.slice(0, 6).join('; ') : ''));

  // ---------------------------------------------------------------- players view
  await page.goto(url);
  await page.waitForSelector('#chart .bar-row');
  let b = await bars();
  const top = (list, k) => list.filter(p => GET[k](p) != null).sort((x, y) => GET[k](y) - GET[k](x) || x.n.localeCompare(y.n))[0];
  check(n > 0 && await count() === n, 'the ranking lists all ' + n + ' players');
  check((await page.title()).startsWith('Football Stars') && (await page.textContent('.brand')).trim() === 'Football Stars' && (await page.textContent('.foot')).trim().startsWith('Football Stars'), 'the site is called Football Stars');
  check(await page.$$eval('#podium .pod', e => e.length) === 3 && b.length === 25, 'the podium shows three leaders and the list the top 25');
  check(await page.$$eval('#rows, #table, .tablecard', e => e.length) === 0, 'there is no table of all players');
  check(b[0].name === top(PLAYERS, 'm').n, 'matches are led by ' + top(PLAYERS, 'm').n);
  check(await page.$$eval('#chart .flag svg', e => e.length) === 25, 'the list shows a flag for every player');
  check(await page.evaluate(() => window.PLAYERS.every(p => window.FLAGS[p.c])), 'every country in the data has a flag');

  // position filter
  for (const pos of ['A', 'M', 'D', 'G']) {
    await page.click('#pos button[data-pos="' + pos + '"]');
    b = await bars();
    const want = PLAYERS.filter(p => p.p === pos).length;
    check(await count() === want && want > 0 && b.every(x => x.pos === pos), 'position ' + pos + ' shows its ' + want + ' players');
  }
  await page.click('#pos button[data-pos="all"]');
  const rivaldo = PLAYERS.find(p => p.n === 'Rivaldo'), matthaus = PLAYERS.find(p => p.n === 'Lothar Matthäus');
  await page.selectOption('#sort', 'g');
  await page.click('#pos button[data-pos="M"]');
  b = await bars();
  const mGoals = PLAYERS.filter(p => p.p === 'M').sort((x, y) => y.g - x.g || x.n.localeCompare(y.n)).slice(0, 25).map(p => p.id);
  check(!b.some(x => x.id === rivaldo.id) && b.map(x => x.id).join() === mGoals.join(), 'midfielders ranked by goals do not include Rivaldo, who is an attacker');
  await page.click('#pos button[data-pos="D"]');
  b = await bars();
  const dGoals = PLAYERS.filter(p => p.p === 'D').sort((x, y) => y.g - x.g || x.n.localeCompare(y.n)).slice(0, 25).map(p => p.id);
  check(!b.some(x => x.id === matthaus.id) && b.map(x => x.id).join() === dGoals.join(), 'defenders ranked by goals do not include Lothar Matthäus, who is a midfielder');
  await page.click('#pos button[data-pos="all"]');
  await page.selectOption('#sort', 'm');

  // every country of the FIFA top 60 (December 2026) has at least 20 players, and the country list is in alphabetical order
  const top60 = [['ESP', 'Spain'], ['ARG', 'Argentina'], ['FRA', 'France'], ['ENG', 'England'], ['POR', 'Portugal'], ['BRA', 'Brazil'], ['MAR', 'Morocco'], ['BEL', 'Belgium'], ['NED', 'Netherlands'], ['COL', 'Colombia'], ['GER', 'Germany'], ['SUI', 'Switzerland'],
    ['MEX', 'Mexico'], ['ITA', 'Italy'], ['CRO', 'Croatia'], ['USA', 'United States'], ['JPN', 'Japan'], ['SEN', 'Senegal'], ['NOR', 'Norway'], ['URU', 'Uruguay'], ['DEN', 'Denmark'], ['AUT', 'Austria'], ['IRN', 'Iran'], ['ECU', 'Ecuador'], ['CAN', 'Canada'],
    ['EGY', 'Egypt'], ['AUS', 'Australia'], ['CIV', 'Ivory Coast'], ['NGA', 'Nigeria'], ['KOR', 'South Korea'], ['PAR', 'Paraguay'], ['ALG', 'Algeria'], ['TUR', 'Turkey'], ['SWE', 'Sweden'], ['RUS', 'Russia'], ['UKR', 'Ukraine'], ['HUN', 'Hungary'], ['POL', 'Poland'],
    ['COD', 'DR Congo'], ['GRE', 'Greece'], ['WAL', 'Wales'], ['CMR', 'Cameroon'], ['MLI', 'Mali'], ['SCO', 'Scotland'], ['PAN', 'Panama'], ['SRB', 'Serbia'], ['SVK', 'Slovakia'], ['RSA', 'South Africa'], ['SVN', 'Slovenia'], ['VEN', 'Venezuela'], ['CHI', 'Chile'],
    ['PER', 'Peru'], ['CZE', 'Czech Republic'], ['KSA', 'Saudi Arabia'], ['CRC', 'Costa Rica'], ['IRL', 'Republic of Ireland'], ['BIH', 'Bosnia and Herzegovina'], ['ROU', 'Romania'], ['BFA', 'Burkina Faso'], ['UZB', 'Uzbekistan']];
  const opts = await page.$$eval('#country option', os => os.slice(1).map(o => ({ code: o.value, name: o.textContent.replace(/ \(\d+\)$/, '') })));
  const names = opts.map(o => o.name);
  const sorted = names.slice().sort((x, y) => x.localeCompare(y));
  const few = top60.filter(([c]) => PLAYERS.filter(p => p.c === c).length < 20).map(([c, n]) => n + ' ' + PLAYERS.filter(p => p.c === c).length);
  const misnamed = top60.filter(([c, n]) => { const o = opts.find(x => x.code === c); return !o || o.name !== n; }).map(([c, n]) => n);
  const least = Math.min(...top60.map(([c]) => PLAYERS.filter(p => p.c === c).length));
  check(few.length === 0 && misnamed.length === 0 && names.join() === sorted.join() && names.indexOf('Germany') < names.indexOf('Ghana'),
    'all ' + top60.length + ' top-ranked countries have at least 20 players (the smallest has ' + least + '), and the country list is alphabetical (' + names.length + ' countries, Germany at ' + (names.indexOf('Germany') + 1) + ')' + (few.length ? ' — too few: ' + few.join(', ') : '') + (misnamed.length ? ' — other names: ' + misnamed.join(', ') : ''));

  // era filter
  await page.click('#eras button[data-era="1990"]');
  b = await bars();
  const n90 = PLAYERS.filter(p => p.e.includes(1990)).length;
  check(await count() === n90 && b.every(x => byId.get(x.id).e.includes(1990)), 'the 1990s filter keeps only players who played in the 1990s (' + n90 + ')');
  await page.click('#eras button[data-era="1980"]');
  const n8090 = PLAYERS.filter(p => p.e.includes(1980) || p.e.includes(1990)).length;
  check(await count() === n8090 && n8090 > n90, 'adding the 1980s widens the list (' + n90 + ' -> ' + n8090 + ')');
  await page.click('#eras button[data-era="all"]');

  // search: clubs, players, countries
  const textHits = q => PLAYERS.filter(p => key(p.n + ' ' + p.cl.join(' ')).includes(key(q))).length;
  await page.fill('#q', 'arsenal');
  check(await count() === textHits('arsenal') && await count() > 3, 'search by club works (' + await count() + ' for "arsenal")');
  await page.fill('#q', 'Russia');
  b = await bars();
  const rus = PLAYERS.filter(p => p.c === 'RUS');
  check((await page.inputValue('#country')) === 'RUS' && await count() === rus.length && b.every(x => byId.get(x.id).c === 'RUS'), 'typing "Russia" filters to the ' + rus.length + ' Russian players, not to clubs with "Borussia" in the name');
  await page.fill('#q', 'Germany');
  b = await bars();
  const ger = PLAYERS.filter(p => p.c === 'GER');
  check((await page.inputValue('#country')) === 'GER' && await count() === ger.length && b.every(x => byId.get(x.id).c === 'GER'), 'typing "Germany" filters to the ' + ger.length + ' German players');
  await page.fill('#q', 'por');
  b = await bars();
  check((await page.inputValue('#country')) === 'all' && await count() === textHits('por') && await count() > rus.length && b.some(x => byId.get(x.id).c !== 'POR'), 'a query that is also the start of a club name ("por" → Porto) searches the text instead of a country (' + await count() + ' players)');
  await page.fill('#q', 'portu');
  const sug = await page.$$eval('#sug button', els => els.map(e => e.textContent));
  check(sug.some(t => /Portugal/.test(t)) && sug.some(t => !/Country/.test(t)), 'the suggestions offer both the country and the players for an ambiguous query (' + sug.length + ' suggestions)');
  // the suggestion list must sit under the search box, one row per suggestion, and scroll when it is long
  const box = await page.evaluate(() => {
    const sb = document.querySelector('#searchbox').getBoundingClientRect(), sg = document.querySelector('#sug').getBoundingClientRect(), sug = document.querySelector('#sug');
    const tops = Array.from(sug.querySelectorAll('button')).map(b => Math.round(b.getBoundingClientRect().top));
    const flags = Array.from(sug.querySelectorAll('.flag svg')).map(f => Math.round(f.getBoundingClientRect().width));
    const rows = Array.from(sug.querySelectorAll('button')).map(b => b.getBoundingClientRect());
    // the first row starts inside the box; a long list scrolls at its fixed height, so the last row may be cut off
    const fits = rows.length > 0 && rows[0].top >= sg.top && rows[0].bottom <= sg.bottom + 1;
    return { under: sg.top >= sb.bottom, fits,
      scrolls: sug.scrollHeight > sug.clientHeight, stacked: tops.every((t, i) => i === 0 || t > tops[i - 1]), height: Math.round(sg.height), n: tops.length, flags };
  });
  check(box.under && box.fits && box.stacked && box.height > 40 * Math.min(box.n, 4) && box.flags.length > 0 && box.flags.every(w => w > 5 && w <= 30), 'the suggestion list opens under the search box, one row per suggestion and a small flag' + (box.scrolls ? ', scrolling when it is long' : ''));
  await page.click('#qclear');
  check(await count() === n && (await page.inputValue('#q')) === '' && (await page.isHidden('#sug')), 'clearing the search restores the full list of ' + n);

  // everyone who ever played for a club comes up, in the suggestions and in the list
  const playedFor = club => PLAYERS.filter(p => p.sp.some(x => x[0].toLowerCase().includes(club.toLowerCase())));
  const searchShows = async (club, sort) => {
    await page.fill('#q', club);
    if (sort) await page.selectOption('#sort', sort);
    const who = playedFor(club);
    const sugIds = await page.$$eval('#sug button[data-id]', els => els.map(e => +e.dataset.id));
    const rowIds = (await bars()).map(x => x.id);
    return { who, all: who.every(p => sugIds.includes(p.id) && rowIds.includes(p.id)), n: who.length, sug: sugIds.length, rows: rowIds.length, title: await page.textContent('#chart-title'), empty: await page.isVisible('#empty'), head: await page.textContent('#sug .sug-head') };
  };
  const liv = await searchShows('Liverpool', 'm');
  const salah = PLAYERS.find(p => p.n === 'Mohamed Salah');
  check(liv.all && liv.sug === liv.n && liv.rows === liv.n && liv.n >= 19 && liv.title === 'All ' + liv.n && !liv.empty, 'searching "Liverpool" lists all ' + liv.n + ' players who played there, in the suggestions and in the list (' + liv.sug + ' suggestions, ' + liv.rows + ' rows)');
  check((await page.$$eval('#sug button[data-id]', els => els.map(e => e.textContent))).some(t => /Mohamed Salah/.test(t) && /Liverpool 2017–2026/.test(t)), 'Salah comes up for "Liverpool", with the years he played there');
  const bar = await searchShows('Barcelona', 'm');
  check(bar.all && bar.sug === bar.n && bar.rows === bar.n && bar.n > 25 && bar.title === 'All ' + bar.n && /scroll for more/.test(bar.head || ''), 'searching "Barcelona" lists all ' + bar.n + ' players who played there, not just the top 25');
  const livBd = await searchShows('Liverpool', 'bd');
  check(livBd.all && livBd.rows === livBd.n && !livBd.empty, 'a search lists players with no value for the chosen statistic too (' + livBd.rows + ' of ' + livBd.n + ' for Liverpool sorted by Ballon d\'Or)');
  const livA = await searchShows('Liverpool', 'a');
  check(livA.all && livA.rows === livA.n, 'a search also lists players with a value of zero for the chosen statistic (' + livA.rows + ' of ' + livA.n + ' for Liverpool sorted by assists)');
  await page.selectOption('#sort', 'm');
  await page.click('#qclear');
  check(await count() === n && (await page.textContent('#chart-title')) === 'Top 25' && (await bars()).length === 25, 'clearing the search brings back the top 25');

  // every statistic ranks correctly
  const statKeys = await page.$$eval('#sort option', os => os.map(o => o.value));
  check(statKeys.length === 13 && statKeys.includes('mv') && !statKeys.includes('tw'), 'there are 13 statistics to rank by, market value is one of them and tackles won is not');
  for (const k of statKeys) {
    await page.selectOption('#sort', k);
    b = await bars();
    const withValue = PLAYERS.filter(p => GET[k](p) > 0);
    const want = top(PLAYERS, k);
    const desc = b.every((x, i) => i === 0 || x.v <= b[i - 1].v);
    const ranks = await page.$$eval('#chart .rk', els => els.map(e => +e.textContent));
    const ties = b.every((x, i) => i === 0 || (x.v === b[i - 1].v ? ranks[i] === ranks[i - 1] : ranks[i] === i + 1));
    const lead = (await page.textContent('#chart .bar-row .v')).trim();
    check(desc && b.every(x => x.v > 0) && b.length === Math.min(25, withValue.length) && GET[k](byId.get(b[0].id)) === GET[k](want) && b[0].name === want.n && ties,
      'rank by ' + k + ': ' + want.n + ' leads with ' + lead + ' (' + withValue.length + ' players have a value)');
  }
  // market value: the ranking, the tile on the card with the date the figure was set, and nothing for a player without a value
  const valuable = PLAYERS.filter(p => p.mv > 0).sort((x, y) => y.mv - x.mv || x.n.localeCompare(y.n));
  const noValue = PLAYERS.find(p => p.mv == null);
  await page.selectOption('#sort', 'mv');
  b = await bars();
  const topValue = (await page.textContent('#chart .bar-row .v')).trim();
  check(valuable.length > 100 && b.length === Math.min(25, valuable.length) && b[0].name === valuable[0].n && /^€\d/.test(topValue), 'the market value ranking shows the ' + b.length + ' most valuable players, ' + valuable[0].n + ' first (' + topValue + ')');
  await open(valuable[0].id);
  const mvTile = await page.$$eval('#m-body .tile', els => { const t = els.find(e => /^Market value/.test(e.textContent)); return t ? t.textContent.replace(/\s+/g, ' ').trim() : ''; });
  check(/^Market value\s*€/.test(mvTile) && /Transfermarkt, \d{1,2} [A-Z][a-z]{2} \d{4}/.test(mvTile), valuable[0].n + ': the card shows the market value and the date it was set (' + mvTile + ')');
  await open(noValue.id);
  check(!(await page.textContent('#m-body')).includes('Market value'), noValue.n + ': a player without a market value has no such tile');
  await page.keyboard.press('Escape');
  await page.selectOption('#sort', 'm');
  // zero is not a result: goalkeepers with no goals are left out, and a ranking with no values at all says so
  await page.click('#pos button[data-pos="G"]');
  await page.selectOption('#sort', 'g');
  b = await bars();
  const gkGoals = PLAYERS.filter(p => p.p === 'G' && p.g > 0).length;
  check(b.length === Math.min(25, gkGoals) && b.every(x => x.v > 0), 'goalkeepers ranked by goals show only those who scored (' + b.length + ' of ' + gkGoals + ')');
  await page.click('#pos button[data-pos="all"]');
  await page.selectOption('#country', 'URU');   // no Uruguayan has won the Ballon d'Or
  await page.selectOption('#sort', 'bd');
  check(await page.isVisible('#empty') && (await page.textContent('#empty-title')) === 'No player has a value for this statistic.' && !(await page.isVisible('#leaders')) && (await page.$$eval('#chart .bar-row', e => e.length)) === 0, 'a ranking with nothing to show says so');
  await page.selectOption('#country', 'all');
  await page.selectOption('#sort', 'm');

  // ---------------------------------------------------------------- player card
  const messi = PLAYERS.find(p => p.n === 'Lionel Messi');
  await open(messi.id);
  check((await page.textContent('#m-name')) === 'Lionel Messi', 'a deep link opens the player card');
  check(!(await page.textContent('#m-body')).includes('in the match list') && (await page.textContent('h1')).trim() === 'Football player statistics', 'the card no longer says "in the match list" and the heading reads "Football player statistics"');
  check((await page.textContent('#m-meta .pos')) === 'Attacker', 'the card heading shows one position line, without a sub-position');
  check(await page.$$eval('#m-body .tile', e => e.length) >= 10, 'the card shows the statistic tiles (' + await page.$$eval('#m-body .tile', e => e.length) + ')');
  const career = await page.$$eval('#m-body .legend.sp span', els => els.map(e => e.textContent.trim()));
  check(career.length === messi.sp.length + (messi.ns ? 1 : 0) && career.every(t => /\d{4}/.test(t)) && (await page.$$eval('#m-body .spells, #m-body .spell', e => e.length)) === 0, 'the card lists every club and the national team with the years played, and no bars (' + career.length + ' rows)');
  check(await page.$$eval('#m-body .posbar i', e => e.length) === messi.pp.length, 'the card shows the share of matches per position (' + messi.pp.map(x => x[0] + ' ' + x[1] + '%').join(', ') + ')');
  check(await page.$$eval('#m-body .timeline .col', e => e.length) === messi.yr.length, 'the card shows the year-by-year timeline (' + messi.yr.length + ' years)');
  const tr = await page.$$eval('#m-body .trophy', els => els.map(e => ({ btn: e.tagName === 'BUTTON', n: e.querySelector('span').textContent })));
  const withRows = messi.tr.filter(t => t[3] && t[3].length).length;
  check(tr.length === messi.tr.length && tr.filter(t => t.btn).length === withRows, 'the trophy cabinet lists every title, with the years for ' + withRows + ' of ' + messi.tr.length);
  await page.click('#m-body button.trophy');
  const first = await page.$eval('#m-body button.trophy', e => ({ open: e.getAttribute('aria-expanded'), years: e.nextElementSibling.querySelectorAll('span').length, hidden: e.nextElementSibling.hidden }));
  check(first.open === 'true' && !first.hidden && first.years > 0, 'clicking a title shows the years it was won (' + first.years + ')');
  check(await page.$$eval('#m-body .note', e => e.length) >= 1, 'the card explains where its match-list figures come from');
  check(await page.$eval('#m-wiki', a => a.href) === 'https://en.wikipedia.org/wiki/Lionel_Messi', 'the card links to the Wikipedia article');
  check(/transfermarkt\.com\/-\/profil\/spieler\/28003$/.test(await page.$eval('#m-tm', a => a.href)), 'the card links to the Transfermarkt profile');
  await page.keyboard.press('ArrowRight');
  check((await page.textContent('#m-name')) !== 'Lionel Messi' && /player=\d+/.test(await page.evaluate(() => location.hash)), 'arrow keys move to the next player and the address follows');
  await page.keyboard.press('Escape');
  check(await page.$eval('#modal', m => m.hidden), 'Escape closes the card');

  const alisson = PLAYERS.find(p => p.n === 'Alisson');
  await open(alisson.id);
  const alissonText = (await page.textContent('#m-body')).replace(/,/g, '');
  const alissonTile = (await page.textContent('#m-body .tile .v')).replace(/,/g, '');
  check(alissonTile === String(alisson.m) && (alisson.tm === alisson.m || !alissonText.includes(String(alisson.tm))), 'Alisson shows one matches figure on the card (' + alisson.m + '), not a second one from the match list (' + alisson.tm + ')');

  // a card opens at the top, also after another card was scrolled down, and is never cut off on a small screen
  await page.evaluate(() => { document.querySelector('#sheet').scrollTop = 99999; });
  await page.keyboard.press('Escape');
  await open(alisson.id);
  const cardTop = await page.evaluate(() => { const s = document.querySelector('#sheet').getBoundingClientRect(); return { scroll: document.querySelector('#sheet').scrollTop, top: Math.round(s.top), bottom: Math.round(s.bottom) }; });
  check(cardTop.scroll === 0 && cardTop.top >= 0 && cardTop.bottom <= 900, 'a card opens at the top and fits the window (' + JSON.stringify(cardTop) + ')');

  // the other kinds of card
  const noData = PLAYERS.filter(p => p.tm == null), noTitles = PLAYERS.find(p => !p.tr || !p.tr.length), thin = PLAYERS.find(p => p.tm != null && p.tm < 0.6 * p.m);
  const league = PLAYERS.find(p => p.sc === 'league' || p.sc === 'box'), noTime = PLAYERS.find(p => !p.yr || p.yr.length < 2);
  const clubTime = PLAYERS.find(p => p.yrk === 'club' && p.yr && p.yr.length > 1);
  check(noData.length === 1 && noData.every(p => p.t == null && p.m > 0 && p.sp.length > 0 && p.pq === 0), 'the player without a Transfermarkt profile has no match-list data, but his Wikipedia figures (' + noData.map(p => p.n + ' ' + p.m).join(', ') + ')');
  if (noData.length) {
    await open(noData[0].id);
    check((await page.textContent('#m-body')).includes('No match list was available') && await page.isHidden('#m-tm') && await page.isVisible('#m-wiki') && (await page.$$eval('#m-body .tile', e => e.length)) >= 2,
      noData[0].n + ': a card without a match list says so and links to Wikipedia only');
  }
  const streak = PLAYERS.find(p => p.lsd && p.lsd[0] && p.lsd[1]);
  await open(streak.id);
  const streakText = await page.$$eval('#m-body .tile', els => (els.find(e => /Scoring streak/.test(e.textContent)) || {}).textContent || '');
  check(/\d{1,2} [A-Z][a-z]{2} \d{4}–\d{1,2} [A-Z][a-z]{2} \d{4}/.test(streakText) && !/\d{4} – \d/.test(streakText) && /\d{4}–\d{4}/.test(await page.textContent('#m-meta')), 'date ranges use one format everywhere: 2009–2018, also for the scoring streak (' + streakText.replace(/\s+/g, ' ').trim() + ')');
  await open(noTitles.id);
  check(await page.$$eval('#m-body .trophy', e => e.length) === 0 && (await page.textContent('#m-body')).includes('No senior titles'), noTitles.n + ': a card without titles says so');
  await open(thin.id);
  check((await page.textContent('#m-body')).includes('% of the career matches'), thin.n + ': a card with a thin match list says what share of the career it holds');
  await open(league.id);
  check((await page.textContent('#m-body')).includes('infobox totals'), league.n + ': a card without a complete career table says that matches and goals are the infobox totals');
  await open(noTime.id);
  check(await page.$$eval('#m-body .timeline', e => e.length) === 0, noTime.n + ': a card without a year-by-year table leaves the chart out');
  if (clubTime) {
    await open(clubTime.id);
    check((await page.textContent('#m-body')).includes('Club matches and goals by season'), clubTime.n + ': a club-only timeline is labelled as such');
  }

  // the club a player is still at is marked on the time axis and named under the name; nothing is said about the national team
  const nowYear = Math.max(...PLAYERS.flatMap(p => p.sp.map(x => x[2])));
  const nowSpell = p => { let best = -1; p.sp.forEach((x, i) => { if (x[2] === nowYear && (best < 0 || x[1] >= p.sp[best][1])) best = i; }); return best; };
  const stillClub = p => { const i = nowSpell(p); return i < 0 ? null : p.sp[i][0].replace(/^→\s*/, ''); };
  const withClub = PLAYERS.filter(stillClub), withNone = PLAYERS.filter(p => !stillClub(p));
  const nowSample = withClub.slice(0, 40).concat(withNone.slice(0, 30));
  const nowBad = [];
  for (const p of nowSample) {
    await open(p.id);
    const tags = await page.$$eval('#m-body .legend.sp .now', els => els.map(e => ({ nat: e.classList.contains('nat'), text: e.textContent.replace(/\s+/g, ' ').trim() })));
    const meta = (await page.$('#m-meta .nowclub')) ? (await page.textContent('#m-meta .nowclub')).replace(/\s+/g, ' ').trim() : '';
    const club = stillClub(p);
    const okClub = club ? tags.length === 1 && !tags[0].nat && tags[0].text.startsWith(club + ' ') && /\bnow\b/i.test(tags[0].text) && meta === 'Now at ' + club : tags.length === 0 && meta === '';
    if (!okClub || /playing for|still play/i.test(await page.textContent('#m-meta'))) nowBad.push(p.n + ' [' + tags.map(t => t.text).join(' | ') + '] [' + meta + ']');
  }
  check(nowBad.length === 0 && withClub.length > 0 && nowSample.length >= 60, 'the club a player is still at is marked on the time axis and named under the name, and the card says nothing about the national team (' + withClub.length + ' players with a club, ' + withNone.length + ' without; ' + nowSample.length + ' cards checked)' + (nowBad.length ? ' — ' + nowBad.slice(0, 5).join('; ') : ''));

  // compare from a card, and the random button
  await open(messi.id);
  await page.click('#m-compare');
  check(await page.$eval('#view-compare', v => !v.hidden) && (await page.inputValue('#pickA')) === 'Lionel Messi' && (await page.inputValue('#pickB')).length > 0, '"Compare with…" opens the comparison with this player and a rival');
  await page.click('#random');
  check(await page.$eval('#modal', m => !m.hidden) && (await page.textContent('#m-name')).length > 1, 'the random button opens a player card');
  await page.keyboard.press('Escape');
  // random: 60 picks in a row with a filter on a small country must all differ and not all be from that country
  await page.goto(url);
  await page.waitForSelector('#chart .bar-row');
  await page.selectOption('#country', 'URU');
  const picks = [];
  for (let i = 0; i < 60; i++) { await page.click('#random'); picks.push(await page.textContent('#m-name')); await page.keyboard.press('Escape'); }
  const gaps = picks.map((n, i) => { for (let j = i + 1; j < picks.length; j++) if (picks[j] === n) return j - i; return Infinity; });
  check(Math.min(...gaps) > 40 && picks.some(n => !PLAYERS.find(p => p.n === n).cl.join(' ').includes('Uruguay')), 'the random button never repeats a player within 40 picks and ignores the filters (' + new Set(picks).size + ' different players in 60 picks)');
  await page.selectOption('#country', 'all');

  // a card opened with the random button has one button, Random, and it goes to another random player
  await page.click('#random');
  const nav = [await page.textContent('#m-name')];
  for (const b of ['#m-next', '#m-next', '#m-next', '#m-next', '#m-next']) { await page.click(b); nav.push(await page.textContent('#m-name')); }
  check(new Set(nav).size === nav.length && (await page.textContent('#m-next')) === 'Random →' && await page.isVisible('#m-next') && await page.isHidden('#m-prev'), 'on a random card there is one button, Random, and it goes to another random player (' + new Set(nav).size + ' different players in ' + nav.length + ' steps)');
  await page.keyboard.press('ArrowRight');
  const afterKey = await page.textContent('#m-name');
  await page.keyboard.press('ArrowLeft');
  const afterLeft = await page.textContent('#m-name');
  check(afterKey !== nav[nav.length - 1] && afterLeft !== afterKey, 'both arrow keys do the same on a random card');
  await page.keyboard.press('Escape');
  const listFirst = (await bars())[0].name;
  await page.click('#chart .bar-row');
  const opened = await page.textContent('#m-name');
  await page.click('#m-next');
  check(opened === listFirst && (await page.textContent('#m-next')) === 'Next →' && await page.isVisible('#m-prev') && (await page.textContent('#m-name')) === (await bars())[1].name, 'a card opened from the list shows Previous and Next again and steps through the list');
  await page.keyboard.press('Escape');

  // deep link with filters
  await page.goto(url + '#tab=players&pos=G&era=2000&sort=cs');
  await page.waitForSelector('#chart .bar-row');
  b = await bars();
  const gk = top(PLAYERS.filter(p => p.p === 'G' && p.e.includes(2000)), 'cs');
  check(b.length > 5 && b.every(x => x.pos === 'G') && b[0].name === gk.n && (await page.inputValue('#sort')) === 'cs' && (await page.getAttribute('#pos button.on', 'data-pos')) === 'G',
    'a deep link restores position, era and ranking (' + b.length + ' goalkeepers shown, leader ' + b[0].name + ')');

  // ---------------------------------------------------------------- compare
  await page.goto(url + '#tab=compare');
  await page.click('#pickA');
  await page.fill('#pickA', 'zidane');
  await page.click('#sugA button');
  await page.click('#pickB');
  await page.fill('#pickB', 'maldini');
  await page.click('#sugB button');
  check((await page.textContent('.cmp-side.a h3')) === 'Zinédine Zidane' && (await page.textContent('.cmp-side.b h3')) === 'Paolo Maldini', 'the compare tab picks two players');
  const axes = await page.$$eval('.radar .rl', els => els.map(e => e.textContent));
  check(await page.$$eval('.cmp-grid .rowline', e => e.length) >= 16 && axes.length === 6 && axes.includes('Penalties scored') && !axes.includes('Tackles won'), 'the comparison shows every statistic and a radar chart with penalties scored');
  await page.click('#swap');
  check((await page.textContent('.cmp-side.a h3')) === 'Paolo Maldini', 'swap works');
  // copy link: the browser copies it, and when it refuses, the link is shown selected
  const copy = async setup => {
    await page.evaluate(setup);
    await page.click('#copycmp');
    await page.waitForTimeout(250);
    return page.evaluate(() => ({ msg: document.querySelector('#copy-msg').textContent, link: (document.querySelector('#copy-link') || {}).value || null, href: location.href }));
  };
  const copied = await copy(() => { document.execCommand = () => true; });
  check(copied.msg === 'Link copied' && copied.link === null, 'Copy link reports that the link was copied');
  const refused = await copy(() => { document.execCommand = () => false; Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); });
  check(refused.link === refused.href && /Copy the link/.test(refused.msg), 'when the browser refuses to copy, the link is shown in a box to copy by hand');
  await page.click('#randompair');
  check((await page.textContent('.cmp-side.a h3')) !== (await page.textContent('.cmp-side.b h3')), 'a random matchup picks two different players');

  // ---------------------------------------------------------------- quiz
  await page.goto(url + '#tab=quiz');
  await page.waitForSelector('#quiz-clues li');
  check(await page.evaluate(() => document.querySelector('.pitch') === null && !document.body.innerText.includes('from 20')), 'the pitch background is gone and no date range is written as "from … to …"');
  check(await page.$$eval('#quiz-clues li', e => e.length) === 3 && await page.$$eval('#quiz-answers button', e => e.length) === 4, 'the quiz shows three clues and four answers');
  check(await page.$$eval('#quiz-clues svg', e => e.length) === 0, 'the quiz never shows a flag among the clues');
  check((await page.textContent('#quiz-score')) === '0' && (await page.textContent('#quiz-max')) === '0' && (await page.textContent('#quiz-n')) === '0', 'the quiz starts at 0 of 0 possible points and 0 questions finished');
  check(!(await page.content()).includes('A attacker'), 'the page never says "A attacker"');
  await page.keyboard.press('1');
  check((await page.textContent('#quiz-result')).length > 10, 'answering shows a result');
  for (const k of ['2', '3', '4']) { if (await page.$('#quiz-next')) break; await page.keyboard.press(k); }   // a wrong answer only adds a clue
  check(await page.$('#quiz-next') !== null && (await page.$$eval('#quiz-answers button:disabled', e => e.length)) === 4, 'the question ends once the player is named or the clues run out');
  check((await page.textContent('#quiz-max')) === '3' && (await page.textContent('#quiz-n')) === '1' && +(await page.textContent('#quiz-score')) <= 3, 'once the first question is finished the score reads out of 3 and the count of questions is 1');
  const nextBtn = await page.evaluate(() => {
    const b = document.querySelector('#quiz-next'), k = b.querySelector('kbd'), r = b.getBoundingClientRect(), t = document.querySelector('#quiz-result .res').getBoundingClientRect();
    const kb = getComputedStyle(k), bb = getComputedStyle(b);
    const lum = c => { const [r, g, bl] = c.match(/\d+/g).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
    return { ownRow: r.top >= t.bottom, height: Math.round(r.height), btnContrast: (Math.max(lum(bb.color), lum(bb.backgroundColor)) + 0.05) / (Math.min(lum(bb.color), lum(bb.backgroundColor)) + 0.05), keyContrast: (Math.max(lum(kb.color), lum(kb.backgroundColor)) + 0.05) / (Math.min(lum(kb.color), lum(kb.backgroundColor)) + 0.05) };
  });
  check(nextBtn.ownRow && nextBtn.height >= 44 && nextBtn.btnContrast >= 7 && nextBtn.keyContrast >= 4.5, 'the Next question button is on its own row and clearly visible (contrast ' + nextBtn.btnContrast.toFixed(1) + ':1, key ' + nextBtn.keyContrast.toFixed(1) + ':1)');
  await page.keyboard.press('Enter');
  check(await page.$$eval('#quiz-clues li', e => e.length) === 3 && await page.$$eval('#quiz-answers button:disabled', e => e.length) === 0, 'Enter moves on to the next question');

  // sixty questions: every clue belongs to the player it is about, only one club is named, and the mix changes
  const KIND = [
    ['era', /^A(n)? (attacker|midfielder|defender|goalkeeper) who played \d{4}–\d{4}\.$/],
    ['club', /^Played for .+ (\d{4}–\d{4}|in \d{4})\.$/],
    ['clubcount', /^Played for \d+ different clubs\.$/],
    ['honour', /^(Won( the)? .+|Was named .+|Top scorer of (the )?.+) in \d{4}(\/\d{2})?( with \d+ goals)?\.$/],
    ['year', /^In \d{4}: [\d,]+ (club )?matches and [\d,]+ goals\.$/],
    ['pos', /^Most often played (as a |at |in |on the )[a-z -]+ \(\d+% of matches\)\.$/],
    ['national', /^Won [\d,]+ caps and scored [\d,]+ international goals\.$/],
    ['stats', /^([\d,]+ hat-tricks|a scoring streak of \d+ games|[\d,]+ penalties of [\d,]+|No other statistics to add\.)/],
    ['tally', /^([\d,]+× Ballon d'Or|[\d,]+ team trophies|[\d,]+ individual awards|[\d,]+ clean sheets|No senior titles on the list\.)/],
    ['totals', /^[\d,]+ matches and [\d,]+ goals(, [\d,]+ assists)?\.$/]
  ];
  const kindOf = t => { const k = KIND.find(x => x[1].test(t)); return k ? k[0] : '?'; };
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const kinds = new Set(), orders = new Set(), clueErrors = [];
  let withHonour = 0, withPool = 0, scoreOk = true;
  for (let i = 0; i < 60; i++) {
    // answer with the three wrong names first, so that all five clues are on screen
    const shown = await page.$$eval('#quiz-clues li', e => e.map(x => x.textContent));
    const cm = /^Played for (.+?) (?:(\d{4})–(\d{4})|in (\d{4}))\.$/.exec(shown.find(c => /^Played for .+ (\d{4}–\d{4}|in \d{4})\.$/.test(c)) || '');
    const names = await page.$$eval('#quiz-answers button', e => e.map(x => x.textContent.replace(/^\d\s*/, '').trim()));
    const right = cm ? names.findIndex(nm => { const o = PLAYERS.find(x => x.n === nm); return o && o.sp.some(x => x[0].replace(/^→\s*/, '') === cm[1] && (cm[2] ? x[1] === +cm[2] && x[2] === +cm[3] : x[1] === +cm[4] && x[2] === +cm[4])); }) : -1;
    if (right < 0) { clueErrors.push('no answer matches the club clue in ' + JSON.stringify(shown)); await page.click('#quiz-skip'); await page.keyboard.press('Enter'); continue; }
    for (let k = 0; k < 4; k++) if (k !== right) await page.keyboard.press(String(k + 1));
    const q = await page.evaluate(() => ({
      clues: [...document.querySelectorAll('#quiz-clues li')].map(e => e.textContent),
      name: (document.querySelector('#quiz-result .res b') || {}).textContent,
      score: +document.querySelector('#quiz-score').textContent, max: +document.querySelector('#quiz-max').textContent, n: +document.querySelector('#quiz-n').textContent
    }));
    const p = PLAYERS.find(x => x.n === q.name);
    if (!p) { clueErrors.push('no player named ' + q.name); continue; }
    if (q.max !== 3 * q.n || q.score > q.max) scoreOk = false;
    const ks = q.clues.map(kindOf);
    if (ks.includes('?')) clueErrors.push(q.name + ': unreadable clue ' + JSON.stringify(q.clues.find((c, j) => ks[j] === '?')));
    if (q.clues.length !== 5 || new Set(ks).size !== 5) clueErrors.push(q.name + ': ' + q.clues.length + ' clues, kinds ' + ks.join('>'));
    const one = { A: 'attacker', M: 'midfielder', D: 'defender', G: 'goalkeeper' }[p.p];
    if (ks[0] !== 'era' || q.clues[0] !== (one === 'attacker' ? 'An ' : 'A ') + one + ' who played ' + p.y[0] + '–' + p.y[1] + '.') clueErrors.push(q.name + ': first clue is "' + q.clues[0] + '"');
    const ci = ks.indexOf('club'), hi = ks.indexOf('honour');
    if (ci < 0 || ks.indexOf('club', ci + 1) >= 0) clueErrors.push(q.name + ': ' + ks.filter(k => k === 'club').length + ' club clues');
    else {
      const m = /^Played for (.+?) ((\d{4})–(\d{4})|in (\d{4}))\.$/.exec(q.clues[ci]);
      const ok = m && p.sp.some(x => x[0].replace(/^→\s*/, '') === m[1] && (m[3] ? x[1] === +m[3] && x[2] === +m[4] : x[1] === +m[5] && x[2] === +m[5]));
      if (!ok) clueErrors.push(q.name + ': club clue "' + q.clues[ci] + '" is not in ' + JSON.stringify(p.sp));
    }
    const clubs = p.sp.map(x => x[0].replace(/^→\s*/, '')).filter(c => c.length >= 4);
    q.clues.forEach((c, j) => {
      if (new RegExp(escRe(p.n), 'i').test(c)) clueErrors.push(q.name + ': the name is in "' + c + '"');
      if (j === ci) return;                                   // the club clue may carry the country in the club's name (Austria Wien)
      // a trophy may carry the country in its name (Coupe de France): look at the rest of the clue
      const text = j === hi ? c.replace(/^(?:Won (?:the )?|Was named |Top scorer of (?:the )?)(.+?) in \d{4}/, ' in $2') : c;
      if (clubs.some(cl => new RegExp('\\b' + escRe(cl) + '\\b', 'i').test(text))) clueErrors.push(q.name + ': a second club is named in "' + c + '"');
      // the country of the national team is not a clue: it would give the answer away — except in a footballer-of-the-year
      // award that belongs to a country, where the user asked for it to be named
      const fromAward = j === hi && /^Was named .+'s /.test(c) && new RegExp('\\b' + escRe(p.cn) + '\\b', 'i').test(c) && c.slice(0, c.indexOf("'s ")).endsWith(p.cn);
      if (!fromAward && new RegExp('\\b' + escRe(p.cn) + '\\b', 'i').test(text)) clueErrors.push(q.name + ': the country is in "' + c + '"');
    });
    if (hi >= 0) {
      const m = / in (\d{4})(?:\/(\d{2}))?(?: with (\d+) goals)?\.$/.exec(q.clues[hi]);
      const years = new Set();
      (p.tr || []).forEach(t => (t[3] || []).forEach(r => { const y = /^(\d{4})(?:\/(\d{2}))?$/.exec(String(r[0])); if (y) { years.add(y[1]); years.add(String(+y[1] + 1)); } }));
      if (!m || !years.has(m[1])) clueErrors.push(q.name + ': honour clue "' + q.clues[hi] + '" has no matching year ' + [...years].join(','));
      else if (m[3] && !(p.tr || []).some(t => t[2] === 'ts' && (t[3] || []).some(r => new RegExp(' - ' + m[3] + ' Goals?$').test(r[1] || '')))) clueErrors.push(q.name + ': top-scorer clue "' + q.clues[hi] + '" has no matching row');
    }
    if (hi >= 0) withHonour++;
    if ((p.tr || []).some(t => t[2] !== 'ts' && !/UNDER|PRIMAVERA|VIAREGGIO|THIRD TIER|DRITTLIGA|SÉRIE B|SUPERETTAN|SERIE C|REGIONALLIGA|SAXONY|MIDDLE RHINE|BADEN|BAVARIAN|SAARLAND|WESTERN GERMAN|NEWCOMER|NORDESTE|TAÇA RIO|GÁUCHA/.test(t[0]))) withPool++;
    ks.forEach(k => kinds.add(k));
    orders.add(ks.join('>'));
    await page.keyboard.press('Enter');
  }
  check(clueErrors.length === 0, 'every clue belongs to the player it is about, and only one club is named' + (clueErrors.length ? ' — ' + clueErrors.slice(0, 4).join(' ; ') : ''));
  check(scoreOk, 'the score always shows the points earned out of three times the number of questions finished');
  check(withHonour >= 0.9 * withPool, 'a trophy and its year are shown whenever the player has one (' + withHonour + ' of ' + withPool + ' questions)');
  check(kinds.size >= 9 && orders.size >= 25, 'the clues vary from question to question (' + kinds.size + ' kinds of clue, ' + orders.size + ' different orders in 60 questions)');
  await page.click('#quiz-reset');
  check((await page.textContent('#quiz-score')) === '0' && (await page.textContent('#quiz-max')) === '0' && (await page.textContent('#quiz-n')) === '0', 'Start again resets the score to 0 of 0');

  // ---------------------------------------------------------------- how it works
  await page.goto(url + '#tab=about');
  check(await page.$$eval('#coverage li', e => e.length) === 7 && await page.$$eval('#srcs .card', e => e.length) === PLAYER_META.sources.length + 1, 'the how-it-works page lists the coverage notes and the sources');
  check(!(await page.content()).includes('ackle') && !(await page.content()).includes('"tw"'), 'the word "tackle" and the tackles data are nowhere in the page');

  // ---------------------------------------------------------------- phone
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url + '#tab=players&sort=g');
  await page.waitForSelector('#chart .bar-row');
  let overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(overflow <= 0 && (await page.$$eval('#chart .bar-row', e => e.length)) === 25, 'the top 25 fits a phone screen without sideways scroll (overflow ' + overflow + ')');
  await page.click('#chart .bar-row');
  const fit = await page.evaluate(() => { const s = document.querySelector('#sheet').getBoundingClientRect(); return { w: Math.round(s.width), top: Math.round(s.top), bottom: Math.round(s.bottom), vh: window.innerHeight, scroll: document.querySelector('#sheet').scrollTop }; });
  check(fit.w <= 390 && fit.top >= 0 && fit.bottom <= fit.vh && fit.scroll === 0, 'the player card fits a phone screen from the top edge to the bottom (' + JSON.stringify(fit) + ')');
  await page.setViewportSize({ width: 390, height: 420 });
  const small = await page.evaluate(() => { const s = document.querySelector('#sheet').getBoundingClientRect(); return { top: Math.round(s.top), bottom: Math.round(s.bottom), vh: window.innerHeight }; });
  check(small.top >= 0 && small.bottom <= small.vh, 'on a short screen the card still starts at the top edge (' + JSON.stringify(small) + ')');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press('Escape');
  await page.goto(url + '#tab=about');
  overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(overflow <= 0, 'the how-it-works page fits a phone screen (overflow ' + overflow + ')');

  check(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  check(external.length === 0, 'no requests to other servers' + (external.length ? ': ' + external.join(' | ') : ''));
  await browser.close();
  if (failures.length) { console.error('\n' + failures.length + ' check(s) failed.'); process.exit(1); }
  console.log('\nAll checks passed.');
})().catch(e => { console.error(e); process.exit(1); });
