#!/usr/bin/env node
// Downloads the public data the site is built from (the raw files are not kept in the repository).
//
//   node tools/fetch-players.js <dir>            everything
//   node tools/fetch-players.js <dir> wiki       Wikipedia articles and Wikidata ids
//   node tools/fetch-players.js <dir> tm         Transfermarkt match lists, title lists and market values (needs Playwright)
//   node tools/fetch-players.js <dir> wiki|tm <titles separated by |>   only these players
//
// <dir> receives wiki.json and tm/<id>.json (the match list, the title list and the market value).
const fs = require('fs');
const path = require('path');
const LIST = require('./players-list.js');

const UA = 'FootballStarsBuild/1.0 (https://github.com/dimkadimon/Football-Stars; one-off dataset build)';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(host, params) {
  const url = 'https://' + host + '/w/api.php?' + new URLSearchParams(params);
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (r.ok) return r.json();
    if (r.status !== 429 && r.status < 500) throw new Error('HTTP ' + r.status + ' for ' + url);
    await sleep(2000 * (attempt + 1));
  }
  throw new Error('no answer for ' + url);
}
const chunks = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };

// ---- Wikipedia articles, Wikidata ids ----
async function fetchWiki(dir, only) {
  const titles = LIST.map(p => p[0]).filter(t => !only || only.includes(t));
  const fetched = {};
  for (const part of chunks(titles, 50)) {
    const j = await api('en.wikipedia.org', { action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: 1, format: 'json', formatversion: 2, titles: part.join('|') });
    const norm = {}, redir = {};
    (j.query.normalized || []).forEach(n => { norm[n.to] = n.from; });
    (j.query.redirects || []).forEach(r => { redir[r.to] = r.from; });
    j.query.pages.forEach(p => {
      const asked = redir[p.title] ? redir[p.title] : norm[p.title] ? norm[p.title] : p.title;
      fetched[asked] = { title: p.title, missing: !!p.missing, wikitext: p.revisions ? p.revisions[0].slots.main.content : '' };
    });
    process.stdout.write('.');
    await sleep(300);
  }
  const missing = titles.filter(t => !fetched[t] || fetched[t].missing);
  console.log('\nWikipedia: ' + (titles.length - missing.length) + ' of ' + titles.length + ' articles' + (missing.length ? '; missing: ' + missing.join(', ') : ''));
  if (missing.length) throw new Error('some articles are missing; fix tools/players-list.js');

  // Wikidata item of each article, then the Transfermarkt id (P2446), the citizenships (P27) and the birth date (P569)
  const qids = {};
  for (const part of chunks(titles, 50)) {
    const j = await api('en.wikipedia.org', { action: 'query', prop: 'pageprops', ppprop: 'wikibase_item', redirects: 1, format: 'json', formatversion: 2, titles: part.join('|') });
    const norm = {}, redir = {};
    (j.query.normalized || []).forEach(n => { norm[n.to] = n.from; });
    (j.query.redirects || []).forEach(r => { redir[r.to] = r.from; });
    j.query.pages.forEach(p => { const asked = redir[p.title] ? redir[p.title] : norm[p.title] ? norm[p.title] : p.title; qids[asked] = p.pageprops ? p.pageprops.wikibase_item : null; });
    await sleep(300);
  }
  const all = Object.values(qids).filter(Boolean);
  const claims = {};
  for (const part of chunks(all, 50)) {
    const j = await api('www.wikidata.org', { action: 'wbgetentities', ids: part.join('|'), props: 'claims', format: 'json' });
    Object.keys(j.entities).forEach(id => { claims[id] = j.entities[id].claims || {}; });
    await sleep(300);
  }
  const val = (c, p) => (c[p] || []).map(s => s.mainsnak.datavalue && s.mainsnak.datavalue.value).filter(Boolean);
  const countries = new Set();
  titles.forEach(t => { const c = claims[qids[t]] || {}; fetched[t].qid = qids[t]; fetched[t].tmId = val(c, 'P2446')[0] || null; fetched[t].p27 = val(c, 'P27').map(v => v.id); fetched[t].birth = (val(c, 'P569')[0] || {}).time || ''; fetched[t].p27.forEach(q => countries.add(q)); });
  const labels = {};
  for (const part of chunks([...countries], 50)) {
    const j = await api('www.wikidata.org', { action: 'wbgetentities', ids: part.join('|'), props: 'labels', languages: 'en', format: 'json' });
    Object.keys(j.entities).forEach(id => { labels[id] = j.entities[id].labels && j.entities[id].labels.en ? j.entities[id].labels.en.value : id; });
    await sleep(300);
  }
  titles.forEach(t => { fetched[t].countries = fetched[t].p27.map(q => labels[q] || q); delete fetched[t].p27; });
  const noTm = titles.filter(t => !fetched[t].tmId);
  console.log('Wikidata: ' + all.length + ' items; ' + (titles.length - noTm.length) + ' with a Transfermarkt id' + (noTm.length ? '; without: ' + noTm.join(', ') : ''));
  fs.mkdirSync(dir, { recursive: true });
  // the file keeps the articles fetched earlier
  const file = path.join(dir, 'wiki.json');
  const pages = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  titles.forEach(t => { pages[t] = fetched[t]; });
  // a few articles need the infobox the build reads the clubs and the national team from
  const FIXES = require('./wiki-fixes.js');
  Object.keys(FIXES).forEach(t => { if (pages[t] && !pages[t].missing) pages[t].wikitext = FIXES[t](pages[t].wikitext); });
  fs.writeFileSync(file, JSON.stringify(pages));
}

// ---- Transfermarkt: the match list and the title list of each player ----
async function fetchTm(dir, only) {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch (e) { throw new Error('Playwright is not installed: npm install --no-save playwright && npx playwright install chromium'); }
  const pages = JSON.parse(fs.readFileSync(path.join(dir, 'wiki.json'), 'utf8'));
  const jobs = Object.keys(pages).filter(t => pages[t].tmId).map(t => ({ title: t, id: pages[t].tmId }));
  const outDir = path.join(dir, 'tm');
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', locale: 'en-US' });
  const page = await ctx.newPage();
  let done = 0, failed = [];
  const list = only ? jobs.filter(j => only.includes(j.title)) : jobs;
  for (const job of list) {
    const file = path.join(outDir, job.id + '.json');
    if (fs.existsSync(file)) { done++; continue; }
    try {
      // 1. the matches: the page loads them from the site's own data service; read that answer
      let games = null;
      const onResp = async r => { if (r.url().includes('/player/' + job.id + '/performance-game')) { try { games = await r.json(); } catch (e) {} } };
      page.on('response', onResp);
      await page.goto('https://www.transfermarkt.com/-/leistungsdaten/spieler/' + job.id, { waitUntil: 'domcontentloaded', timeout: 90000 });
      for (let i = 0; i < 150 && !games; i++) await page.waitForTimeout(200);
      page.off('response', onResp);
      if (!games || !games.data || !Array.isArray(games.data.performance)) throw new Error('no match list');
      // the market value, and the date it was last set, are in the header of the same page
      let market = {};
      for (let i = 0; i < 4 && !market.text; i++) {
        try {
          market = await page.evaluate(() => {
            const el = document.querySelector('.data-header__market-value-wrapper');
            if (!el) return {};
            const u = el.querySelector('.data-header__last-update');
            return { text: el.textContent.replace(u ? u.textContent : '', '').replace(/\s+/g, ' ').trim(), update: u ? u.textContent.trim() : '' };
          });
        } catch (e) { /* the page reloads itself once */ }
        if (!market.text) await page.waitForTimeout(250);
      }
      // 2. the titles: one heading with a count per title or award, each followed by its table
      await page.goto('https://www.transfermarkt.com/-/erfolge/spieler/' + job.id, { waitUntil: 'domcontentloaded', timeout: 90000 });
      // each title is a heading with its count, followed by a table of the seasons and the team
      const readTitles = () => page.evaluate(() => Array.from(document.querySelectorAll('h2')).map(h => {
        const m = /^(\d+)x\s+(.*)$/i.exec((h.innerText || '').replace(/\s+/g, ' ').trim());
        if (!m) return null;
        let table = null;
        for (let el = h.nextElementSibling, i = 0; el && i < 3 && !table; el = el.nextElementSibling, i++) table = el.querySelector ? el.querySelector('table') : null;
        const rows = table ? Array.from(table.querySelectorAll('tr')).map(tr => Array.from(tr.children).map(td => (td.innerText || '').replace(/\s+/g, ' ').trim())) : [];
        return { count: +m[1], name: m[2], rows };
      }).filter(Boolean));
      let titles = null;
      for (let attempt = 0; attempt < 4 && !titles; attempt++) {
        try { await page.waitForSelector('h2', { timeout: 8000 }); await page.waitForTimeout(400); titles = await readTitles(); }
        catch (e) { await page.waitForTimeout(800); }                       // the page sometimes reloads itself once
      }
      if (!titles) throw new Error('no title list');
      const name = await page.evaluate(() => { const h = document.querySelector('h1'); return h ? (h.innerText || '').replace(/\s+/g, ' ').trim() : ''; });
      fs.writeFileSync(file, JSON.stringify({ id: job.id, title: job.title, name, games: games.data.performance, titles, value: market.text || null, valueDate: market.update || null }));
    } catch (e) { failed.push(job.title + ' (' + job.id + '): ' + e.message.slice(0, 80)); }
    done++;
    if (done % 20 === 0 || done === list.length) console.log('Transfermarkt: ' + done + ' of ' + list.length + (failed.length ? ', ' + failed.length + ' failed' : ''));
    await sleep(900);
  }
  await browser.close();
  if (failed.length) { console.log('failed:\n  ' + failed.join('\n  ')); process.exitCode = 1; }
}

(async () => {
  const dir = process.argv[2], what = process.argv[3] || 'all', only = process.argv[4] ? process.argv[4].split('|') : null;
  if (!dir) { console.log('usage: node tools/fetch-players.js <dir> [wiki|tm|all] [titles separated by |]'); process.exit(1); }
  if (what === 'wiki' || what === 'all') await fetchWiki(dir, only);
  if (what === 'tm' || what === 'all') await fetchTm(dir, only);
})().catch(e => { console.error(e.message); process.exit(1); });
