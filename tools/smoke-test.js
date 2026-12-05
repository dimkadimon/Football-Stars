#!/usr/bin/env node
/*
 * Opens index.html in a headless browser and checks the things a visitor relies on.
 * Run:  NODE_PATH=<playwright node_modules> node tools/smoke-test.js [index.html]
 */
'use strict';
const path = require('path');
const { chromium } = require('playwright');

const file = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const url = 'file://' + file;
const failures = [];
const check = (ok, what) => { if (!ok) failures.push(what); console.log((ok ? 'ok   ' : 'FAIL ') + what); };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  const errors = [], external = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('request', r => { if (!/^(file|data):/.test(r.url())) external.push(r.url()); });
  await page.goto(url);
  await page.waitForSelector('#rows tr');

  const rows = () => page.$$eval('#rows tr', trs => trs.map(tr => ({ id: +tr.dataset.id, cells: Array.from(tr.children).map(td => td.textContent.trim()) })));
  const count = async () => +(await page.textContent('#count')).match(/\d+/)[0];
  const statKeys = await page.$$eval('#sort option', os => os.map(o => o.value));

  let r = await rows();
  check(r.length === 274 && await count() === 274, 'the table lists 274 players');
  check(await page.$$eval('#podium .pod', e => e.length) === 3, 'the podium shows three leaders');
  check(await page.$$eval('#chart .bar-row', e => e.length) === 10, 'the chart shows ten bars');
  check((await page.textContent('#podium .pod .nm')) === 'Peter Shilton', 'matches are led by Peter Shilton');

  // position filter
  const lines = await page.evaluate(() => ['A', 'M', 'D', 'G'].map(c => [c, window.PLAYERS.filter(p => p.pc.includes(c)).length]));
  for (const [pos, n] of lines) {
    await page.click('#pos button[data-pos="' + pos + '"]');
    check(await count() === n && n > 0, 'position ' + pos + ' shows ' + n + ' players');
  }
  await page.click('#pos button[data-pos="all"]');

  // era filter: every row must overlap the decade
  await page.click('#eras button[data-era="1990"]');
  r = await rows();
  const years = await page.$$eval('#rows tr .sub', els => els.map(e => e.textContent.match(/(\d{4})–(\d{4})/).slice(1).map(Number)));
  check(r.length > 50 && years.every(y => y[0] <= 1999 && y[1] >= 1990), 'the 1990s filter keeps only players who played in the 1990s (' + r.length + ')');
  await page.click('#eras button[data-era="1980"]');
  check(await count() > r.length, 'adding the 1980s widens the list (' + r.length + ' -> ' + await count() + ')');
  await page.click('#eras button[data-era="all"]');

  // search
  await page.fill('#q', 'arsenal');
  check(await count() > 3 && await count() < 30, 'search by club works (' + await count() + ' for "arsenal")');
  await page.click('#qclear');

  // sorting by every statistic: descending by default, missing values last, ascending on a second click
  for (const k of statKeys) {
    await page.selectOption('#sort', k);
    const head = await page.$$eval('#head th', ths => ths.map(t => t.className));
    const idx = head.findIndex(c => /sorted/.test(c));
    r = await rows();
    const num = t => (t === '–' ? null : parseFloat(t.replace(/,/g, '').replace(/^[^\d-]+/, '')));
    const vals = r.map(x => num(x.cells[idx]));
    const known = vals.filter(v => v !== null);
    const desc = known.every((v, i) => i === 0 || v <= known[i - 1]);
    const nullsLast = vals.indexOf(null) === -1 || vals.indexOf(null) >= known.length;
    await page.click('#head th.sorted button');
    const asc = await page.$$eval('#rows tr', (trs, i) => trs.map(tr => { const t = tr.children[i].textContent.trim(); return t === '–' ? null : parseFloat(t.replace(/,/g, '').replace(/^[^\d-]+/, '')); }).filter(v => v !== null), idx);
    const ascOk = asc.every((v, i) => i === 0 || v >= asc[i - 1]);
    check(desc && nullsLast && ascOk, 'sort by ' + k + ' works both ways (top: ' + r[0].cells[1].split('\n')[0] + ' ' + r[0].cells[idx] + ')');
    await page.click('#head th.sorted button');
  }
  await page.selectOption('#sort', 'm');

  // player card
  await page.click('#rows tr[data-id="3"]');
  await page.waitForSelector('#modal:not([hidden])');
  check((await page.textContent('#m-name')) === 'Lionel Messi', 'clicking a row opens the player card');
  check(await page.$$eval('#m-body .tile', e => e.length) >= 10, 'the card shows the statistic tiles');
  check(await page.$$eval('#m-body .timeline .col', e => e.length) > 15, 'the card shows the year-by-year timeline');
  check(await page.$$eval('#m-body .trophy', e => e.length) > 10, 'the card shows the trophy cabinet');
  check(await page.$eval('#m-wiki', a => a.href) === 'https://en.wikipedia.org/wiki/Lionel_Messi', 'the card links to the Wikipedia article');
  check(/transfermarkt\.com\/-\/profil\/spieler\/28003$/.test(await page.$eval('#m-tm', a => a.href)), 'the card links to the Transfermarkt profile');
  await page.keyboard.press('ArrowRight');
  check((await page.textContent('#m-name')) !== 'Lionel Messi' && /player=\d+/.test(await page.evaluate(() => location.hash)), 'arrow keys move to the next player and the address follows');
  await page.keyboard.press('Escape');
  check(await page.$eval('#modal', m => m.hidden), 'Escape closes the card');

  // compare from a card, and the random button
  await page.click('#rows tr[data-id="3"]');
  await page.waitForSelector('#modal:not([hidden])');
  await page.click('#m-compare');
  check(await page.$eval('#view-compare', v => !v.hidden) && (await page.inputValue('#pickA')) === 'Lionel Messi' && (await page.inputValue('#pickB')).length > 0, '"Compare with…" opens the comparison with this player and a rival');
  await page.click('#random');
  check(await page.$eval('#modal', m => !m.hidden) && (await page.textContent('#m-name')).length > 1, 'the random button opens a player card');
  await page.keyboard.press('Escape');

  // deep link
  await page.goto(url + '#tab=players&pos=G&era=2000&sort=cs');
  await page.waitForSelector('#rows tr');
  r = await rows();
  const gk = await page.$$eval('#rows tr', trs => trs.every(tr => tr.querySelector('.nm .pos').textContent === 'G'));
  check(r.length > 10 && r.length < 42 && gk && (await page.textContent('#rows tr .nm')).includes('Buffon'), 'a deep link restores position, era and sort (' + r.length + ' goalkeepers, leader ' + (await page.textContent('#rows tr .nm')).split('\n')[0] + ')');

  // compare
  await page.goto(url + '#tab=compare');
  await page.click('#pickA');
  await page.fill('#pickA', 'zidane');
  await page.click('#sugA button');
  await page.click('#pickB');
  await page.fill('#pickB', 'maldini');
  await page.click('#sugB button');
  check((await page.textContent('.cmp-side.a h3')) === 'Zinédine Zidane' && (await page.textContent('.cmp-side.b h3')) === 'Paolo Maldini', 'the compare tab picks two players');
  check(await page.$$eval('.cmp-grid .rowline', e => e.length) >= 16 && await page.$('.radar') !== null, 'the comparison shows every statistic and a radar chart');
  await page.click('#swap');
  check((await page.textContent('.cmp-side.a h3')) === 'Paolo Maldini', 'swap works');

  // quiz
  await page.goto(url + '#tab=quiz');
  await page.waitForSelector('#quiz-clues li');
  check(await page.$$eval('#quiz-clues li', e => e.length) === 3 && await page.$$eval('#quiz-answers button', e => e.length) === 4, 'the quiz shows three clues and four answers');
  await page.keyboard.press('1');
  check((await page.textContent('#quiz-result')).length > 10, 'answering shows a result');

  // about
  await page.goto(url + '#tab=about');
  check(await page.$$eval('#coverage li', e => e.length) === 6 && await page.$$eval('#srcs .card', e => e.length) === 5, 'the how-it-works page lists the coverage notes and the sources');

  // phone
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url + '#tab=players&sort=g');
  await page.waitForSelector('#rows tr');
  const vis = await page.$$eval('#rows tr:first-child td', tds => tds.filter(td => td.offsetParent !== null).length);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(vis === 3 && overflow <= 0, 'on a phone the table shows the player and the sorted statistic only, without sideways scroll (cells ' + vis + ', overflow ' + overflow + ')');
  await page.click('#rows tr');
  check(await page.$eval('#sheet', s => s.getBoundingClientRect().width <= 390), 'the player card fits a phone screen');

  check(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  check(external.length === 0, 'no requests to other servers' + (external.length ? ': ' + external.join(' | ') : ''));
  await browser.close();
  if (failures.length) { console.error('\n' + failures.length + ' check(s) failed.'); process.exit(1); }
  console.log('\nAll checks passed.');
})().catch(e => { console.error(e); process.exit(1); });
