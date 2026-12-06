// Country names as they appear in Wikipedia's national-team names and in Wikidata, with their FIFA code.
const CODES = {
  'Argentina': 'ARG', 'Brazil': 'BRA', 'Uruguay': 'URU', 'Colombia': 'COL', 'Chile': 'CHI', 'Peru': 'PER', 'Paraguay': 'PAR',
  'Ecuador': 'ECU', 'Bolivia': 'BOL', 'Venezuela': 'VEN', 'Mexico': 'MEX', 'United States': 'USA', 'Canada': 'CAN',
  'Costa Rica': 'CRC', 'Honduras': 'HON', 'Jamaica': 'JAM', 'Trinidad and Tobago': 'TRI', 'Haiti': 'HAI', 'Panama': 'PAN',
  'El Salvador': 'SLV', 'Guatemala': 'GUA', 'Cuba': 'CUB',
  'England': 'ENG', 'Scotland': 'SCO', 'Wales': 'WAL', 'Northern Ireland': 'NIR', 'Republic of Ireland': 'IRL', 'Ireland': 'IRL',
  'France': 'FRA', 'Germany': 'GER', 'West Germany': 'GER', 'East Germany': 'GDR', 'Italy': 'ITA', 'Spain': 'ESP', 'Portugal': 'POR',
  'Netherlands': 'NED', 'Kingdom of the Netherlands': 'NED', 'Belgium': 'BEL', 'Luxembourg': 'LUX', 'Switzerland': 'SUI', 'Austria': 'AUT',
  'Sweden': 'SWE', 'Norway': 'NOR', 'Denmark': 'DEN', 'Kingdom of Denmark': 'DEN', 'Finland': 'FIN', 'Iceland': 'ISL',
  'Poland': 'POL', 'Czechoslovakia': 'CZE', 'Czech Republic': 'CZE', 'Slovakia': 'SVK', 'Hungary': 'HUN', 'Romania': 'ROU', 'Bulgaria': 'BUL',
  'Yugoslavia': 'SRB', 'Serbia': 'SRB', 'Serbia and Montenegro': 'SRB', 'Croatia': 'CRO', 'Slovenia': 'SVN', 'Bosnia and Herzegovina': 'BIH',
  'North Macedonia': 'MKD', 'Macedonia': 'MKD', 'Albania': 'ALB', 'Montenegro': 'MNE', 'Kosovo': 'KOS',
  'Greece': 'GRE', 'Turkey': 'TUR', 'Cyprus': 'CYP', 'Israel': 'ISR', 'Georgia': 'GEO', 'Armenia': 'ARM', 'Azerbaijan': 'AZE',
  'Kazakhstan': 'KAZ', 'Uzbekistan': 'UZB', 'Ukraine': 'UKR', 'Russia': 'RUS', 'Soviet Union': 'URS', 'Belarus': 'BLR', 'Moldova': 'MDA',
  'Lithuania': 'LTU', 'Latvia': 'LVA', 'Estonia': 'EST',
  'Egypt': 'EGY', 'Morocco': 'MAR', 'Algeria': 'ALG', 'Tunisia': 'TUN', 'Libya': 'LBY', 'Nigeria': 'NGA', 'Ghana': 'GHA',
  "Ivory Coast": 'CIV', "Côte d'Ivoire": 'CIV', 'Senegal': 'SEN', 'Cameroon': 'CMR', 'Mali': 'MLI', 'Guinea': 'GUI', 'Burkina Faso': 'BFA',
  'Togo': 'TOG', 'Benin': 'BEN', 'Niger': 'NIG', 'Chad': 'CHA', 'Congo': 'CGO', 'DR Congo': 'COD', 'Congo DR': 'COD', 'Democratic Republic of the Congo': 'COD', 'Angola': 'ANG', 'Zambia': 'ZAM',
  'Zimbabwe': 'ZIM', 'South Africa': 'RSA', 'Kenya': 'KEN', 'Uganda': 'UGA', 'Tanzania': 'TAN', 'Ethiopia': 'ETH', 'Rwanda': 'RWA',
  'Burundi': 'BDI', 'Mozambique': 'MOZ', 'Malawi': 'MWI', 'Botswana': 'BOT', 'Namibia': 'NAM', 'Madagascar': 'MAD', 'Mauritius': 'MRI',
  'Comoros': 'COM', 'Cape Verde': 'CPV', 'Guinea-Bissau': 'GNB', 'Equatorial Guinea': 'EQG', 'Sierra Leone': 'SLE', 'Liberia': 'LBR',
  'Gambia': 'GAM', 'Mauritania': 'MTN', 'Sudan': 'SDN', 'South Sudan': 'SSD', 'Somalia': 'SOM', 'Djibouti': 'DJI', 'Eritrea': 'ERI',
  'Lesotho': 'LES', 'Eswatini': 'SWZ', 'Central African Republic': 'CTA', 'São Tomé and Príncipe': 'STP', 'Seychelles': 'SEY',
  'Japan': 'JPN', 'South Korea': 'KOR', 'Korea Republic': 'KOR', 'North Korea': 'PRK', 'Korea DPR': 'PRK', 'China': 'CHN', 'China PR': 'CHN',
  'Hong Kong': 'HKG', 'Chinese Taipei': 'TPE', 'Mongolia': 'MNG', 'Macau': 'MAC', 'Guam': 'GUM', 'Northern Mariana Islands': 'NMI',
  'Iran': 'IRN', 'Iraq': 'IRQ', 'Saudi Arabia': 'KSA', 'Qatar': 'QAT', 'United Arab Emirates': 'UAE', 'Bahrain': 'BHR', 'Kuwait': 'KUW',
  'Oman': 'OMA', 'Yemen': 'YEM', 'Jordan': 'JOR', 'Lebanon': 'LBN', 'Syria': 'SYR', 'Palestine': 'PLE', 'Afghanistan': 'AFG',
  'Pakistan': 'PAK', 'India': 'IND', 'Bangladesh': 'BAN', 'Sri Lanka': 'SRI', 'Nepal': 'NEP', 'Bhutan': 'BHU', 'Maldives': 'MDV',
  'Thailand': 'THA', 'Vietnam': 'VIE', 'Indonesia': 'IDN', 'Malaysia': 'MAS', 'Singapore': 'SGP', 'Philippines': 'PHI', 'Myanmar': 'MYA',
  'Cambodia': 'CAM', 'Laos': 'LAO', 'Brunei': 'BRU', 'Timor-Leste': 'TLS',
  'Australia': 'AUS', 'New Zealand': 'NZL', 'Fiji': 'FIJ', 'Papua New Guinea': 'PNG', 'Solomon Islands': 'SOL', 'Vanuatu': 'VAN',
  'New Caledonia': 'NCL', 'Tahiti': 'TAH', 'Samoa': 'SAM', 'American Samoa': 'ASA', 'Tonga': 'TGA', 'Cook Islands': 'COK'
};

// The name shown for a code, when it is not the one the national team goes by on Wikipedia
// (West Germany and Germany are one country on the site; the Soviet Union, Yugoslavia and Czechoslovakia stay as they were).
const NAMES = {
  GER: 'Germany', GDR: 'East Germany', SRB: 'Serbia', CZE: 'Czech Republic', IRL: 'Republic of Ireland', URS: 'Soviet Union',
  DEN: 'Denmark', NED: 'Netherlands', USA: 'United States', KOR: 'South Korea', CIV: 'Ivory Coast', RUS: 'Russia', IRN: 'Iran',
  BIH: 'Bosnia and Herzegovina', MKD: 'North Macedonia', COD: 'DR Congo', RSA: 'South Africa', UAE: 'United Arab Emirates',
  TLS: 'Timor-Leste', CPV: 'Cape Verde', GNB: 'Guinea-Bissau', EQG: 'Equatorial Guinea', CTA: 'Central African Republic', STP: 'São Tomé and Príncipe',
  SWZ: 'Eswatini', CHN: 'China', TPE: 'Chinese Taipei', PRK: 'North Korea', KSA: 'Saudi Arabia', PLE: 'Palestine', BAN: 'Bangladesh',
  SRI: 'Sri Lanka', MYA: 'Myanmar', LAO: 'Laos', BRU: 'Brunei', NZL: 'New Zealand', PNG: 'Papua New Guinea', SOL: 'Solomon Islands',
  NCL: 'New Caledonia', ASA: 'American Samoa', COK: 'Cook Islands', TRI: 'Trinidad and Tobago', NIR: 'Northern Ireland', MNE: 'Montenegro',
  KOS: 'Kosovo', CYP: 'Cyprus', GEO: 'Georgia', ARM: 'Armenia', AZE: 'Azerbaijan', KAZ: 'Kazakhstan', UZB: 'Uzbekistan', BLR: 'Belarus',
  MDA: 'Moldova', LTU: 'Lithuania', LVA: 'Latvia', EST: 'Estonia', LBY: 'Libya', MLI: 'Mali', GUI: 'Guinea', BFA: 'Burkina Faso',
  CHA: 'Chad', CGO: 'Congo', ANG: 'Angola', ZAM: 'Zambia', ZIM: 'Zimbabwe', KEN: 'Kenya', UGA: 'Uganda', TZA: 'Tanzania', ETH: 'Ethiopia',
  RWA: 'Rwanda', BDI: 'Burundi', MOZ: 'Mozambique', MWI: 'Malawi', BOT: 'Botswana', NAM: 'Namibia', MAD: 'Madagascar', MRI: 'Mauritius',
  COM: 'Comoros', SLE: 'Sierra Leone', GAM: 'Gambia', MTN: 'Mauritania', SDN: 'Sudan', SSD: 'South Sudan', SOM: 'Somalia', DJI: 'Djibouti',
  ERI: 'Eritrea', LES: 'Lesotho', SEY: 'Seychelles', HKG: 'Hong Kong', MNG: 'Mongolia', MAC: 'Macau', GUM: 'Guam', NMI: 'Northern Mariana Islands',
  IRQ: 'Iraq', QAT: 'Qatar', BHR: 'Bahrain', KUW: 'Kuwait', OMA: 'Oman', YEM: 'Yemen', JOR: 'Jordan', LBN: 'Lebanon', SYR: 'Syria',
  AFG: 'Afghanistan', PAK: 'Pakistan', IND: 'India', NEP: 'Nepal', BHU: 'Bhutan', MDV: 'Maldives', THA: 'Thailand', VIE: 'Vietnam',
  IDN: 'Indonesia', MAS: 'Malaysia', SGP: 'Singapore', PHI: 'Philippines', CAM: 'Cambodia', FIJ: 'Fiji', VAN: 'Vanuatu', TAH: 'Tahiti',
  SAM: 'Samoa', TGA: 'Tonga', SLV: 'El Salvador', GUA: 'Guatemala', CUB: 'Cuba', HON: 'Honduras', JAM: 'Jamaica', HAI: 'Haiti',
  PAN: 'Panama', BOL: 'Bolivia', VEN: 'Venezuela', CHI: 'Chile', PER: 'Peru', LUX: 'Luxembourg', FIN: 'Finland', ISL: 'Iceland',
  SVK: 'Slovakia', ALB: 'Albania', GRE: 'Greece', TUN: 'Tunisia', TOG: 'Togo', BEN: 'Benin', NIG: 'Niger'
};

module.exports = CODES;
module.exports.NAMES = NAMES;
