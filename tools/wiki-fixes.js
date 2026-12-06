// A few articles do not carry the infobox that the build reads the clubs and the national team from.
// The fixes are applied to the downloaded wikitext by tools/fetch-players.js; each one names its source.
const fields = list => list.map(([k, v]) => '| ' + k + ' = ' + v).join('\n');
const newInfobox = list => '{{Infobox football biography\n' + fields(list) + '\n}}\n';
const prepend = list => text => newInfobox(list) + text;

// adds fields to the first infobox of the article, unless they are already there
const addToInfobox = list => text => {
  const start = text.indexOf('{{Infobox');
  if (start < 0) throw new Error('no infobox to add fields to');
  let depth = 0, end = -1;
  for (let i = start; i < text.length - 1; i++) {
    if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; }
    else if (text[i] === '}' && text[i + 1] === '}') { depth--; i++; if (!depth) { end = i + 1; break; } }
  }
  if (end < 0) throw new Error('the infobox is not closed');
  const tpl = text.slice(start, end);
  if (list.some(([k]) => new RegExp('\\|\\s*' + k + '\\s*=').test(tpl))) return text;
  const body = tpl.replace(/\n?\}\}$/, '');
  return text.slice(0, start) + body + '\n' + fields(list) + '\n}}' + text.slice(end);
};

module.exports = {
  // The infobox names the senior national team (1992–2002) but gives no caps: 87 selections (Wikidata P54 qualifier, also stated on the French article).
  'Losseni Konaté': addToInfobox([['national_caps3', '87'], ['national_goals3', '0']]),

  // No club list in the article: Ferencváros 1953–1967, 356 league matches, 32 goals (Wikidata P54 with its qualifiers).
  'Sándor Mátrai': prepend([
    ['name', 'Sándor Mátrai'], ['birth_date', '{{birth date|1932|11|20|df=y}}'], ['position', 'Defender'],
    ['years1', '1953–1967'], ['clubs1', '[[Ferencvárosi TC|Ferencváros]]'], ['caps1', '356'], ['goals1', '32'],
    ['national_years1', '1956–1967'], ['national_team1', '[[Hungary national football team|Hungary]]'], ['national_caps1', '81'], ['national_goals1', '0']
  ]),

  // No infobox; the club and the national team are those of the career table of the article (Aberdeen 1972–73 to 1990–91, 560 league matches; Scotland 1975–1989, 65 caps).
  'Willie Miller': prepend([
    ['name', 'Willie Miller'], ['birth_date', '{{birth date|1955|5|2|df=y}}'], ['position', 'Defender'],
    ['years1', '1972–1991'], ['clubs1', '[[Aberdeen F.C.|Aberdeen]]'], ['caps1', '560'], ['goals1', '21'],
    ['national_years1', '1975–1989'], ['national_team1', '[[Scotland national football team|Scotland]]'], ['national_caps1', '65'], ['national_goals1', '1']
  ]),

  // No infobox; the clubs, their league matches and the national team are those of the career table of the article, the years those of Wikidata.
  'Javad Nekounam': prepend([
    ['name', 'Javad Nekounam'], ['birth_date', '{{birth date|1980|9|7|df=y}}'], ['position', 'Midfielder'],
    ['years1', '1998–2005'], ['clubs1', '[[Pas F.C.|Pas]]'], ['caps1', '179'], ['goals1', '45'],
    ['years2', '2005–2006'], ['clubs2', '[[Al-Wahda S.C.C.|Al-Wahda]]'], ['caps2', '11'], ['goals2', '3'],
    ['years3', '2006'], ['clubs3', '[[Sharjah FC]]'], ['caps3', '11'], ['goals3', '5'],
    ['years4', '2006–2012'], ['clubs4', '[[CA Osasuna|Osasuna]]'], ['caps4', '149'], ['goals4', '24'],
    ['years5', '2012–2014'], ['clubs5', '[[Esteghlal F.C.|Esteghlal]]'], ['caps5', '44'], ['goals5', '8'],
    ['years6', '2014'], ['clubs6', '[[Kuwait SC]]'], ['caps6', '11'], ['goals6', '1'],
    ['years7', '2014–2015'], ['clubs7', '[[CA Osasuna|Osasuna]] (loan)'], ['caps7', '22'], ['goals7', '5'],
    ['years8', '2015–2016'], ['clubs8', '[[Saipa F.C.|Saipa]]'], ['caps8', '15'], ['goals8', '3'],
    ['years9', '2016'], ['clubs9', '[[Al-Arabi SC (Qatar)|Al-Arabi]]'], ['caps9', '11'], ['goals9', '1'],
    ['national_years1', '2000–2015'], ['national_team1', '[[Iran national football team|Iran]]'], ['national_caps1', '150'], ['national_goals1', '38']
  ]),

  // No infobox and no club table: the clubs and their years are those named in the article (Falkirk from 1992, Heart of Midlothian from 30 June 1996, Everton from 16 February 1999, Rangers from 16 January 2007 until 2012);
  // the caps are the total of the national-team table of the article. The club matches are left to the match list.
  'David Weir (Scottish footballer)': prepend([
    ['name', 'David Weir'], ['birth_date', '{{birth date|1970|5|10|df=y}}'], ['position', 'Defender'],
    ['years1', '1992–1996'], ['clubs1', '[[Falkirk F.C.|Falkirk]]'],
    ['years2', '1996–1999'], ['clubs2', '[[Heart of Midlothian F.C.|Heart of Midlothian]]'],
    ['years3', '1999–2007'], ['clubs3', '[[Everton F.C.|Everton]]'],
    ['years4', '2007–2012'], ['clubs4', '[[Rangers F.C.|Rangers]]'],
    ['national_years1', '1997–2010'], ['national_team1', '[[Scotland national football team|Scotland]]'], ['national_caps1', '69'], ['national_goals1', '1']
  ])
};
